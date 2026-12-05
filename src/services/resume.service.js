const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const logger = require('../core/logger').createServiceLogger('RESUME');

const MAX_PROMPT_CHARS = 6000;
const SUPPORTED_EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.md']);

class ResumeService {
  constructor() {
    this.resume = null;
    this.storagePath = this._resolveStoragePath();
    this._loadFromDisk();
  }

  _resolveStoragePath() {
    try {
      const { app } = require('electron');
      if (app && typeof app.getPath === 'function') {
        return path.join(app.getPath('userData'), 'resume-profile.json');
      }
    } catch (_) {
      // Running outside Electron (unit tests / CLI)
    }
    return path.join(process.cwd(), '.medha-one-resume.json');
  }

  _loadFromDisk() {
    try {
      if (fs.existsSync(this.storagePath)) {
        const raw = fs.readFileSync(this.storagePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.text === 'string' && parsed.text.trim()) {
          this.resume = parsed;
        }
      }
    } catch (error) {
      logger.warn('Failed to load persisted resume profile', { error: error.message });
    }
  }

  _saveToDisk() {
    try {
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.storagePath, JSON.stringify(this.resume, null, 2), 'utf8');
    } catch (error) {
      logger.warn('Failed to persist resume profile', { error: error.message });
    }
  }

  getStatus() {
    if (!this.resume) {
      return {
        loaded: false,
        fileName: null,
        fileType: null,
        uploadedAt: null,
        charCount: 0,
        wordCount: 0,
        preview: '',
        analysis: null
      };
    }
    const analysis = this.resume.analysis || this._extractLocalAnalysis(this.resume.text);
    return {
      loaded: true,
      fileName: this.resume.fileName,
      fileType: this.resume.fileType,
      uploadedAt: this.resume.uploadedAt,
      charCount: this.resume.charCount,
      wordCount: this.resume.wordCount,
      preview: this.resume.text.slice(0, 320),
      analysis
    };
  }

  _extractLocalAnalysis(text) {
    const clean = String(text || '').trim();
    const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const headline = (lines[0] || '').slice(0, 120);

    const skillCatalog = [
      'Python', 'Java', 'C++', 'C#', 'Go', 'Golang', 'Rust', 'JavaScript', 'TypeScript',
      'React', 'Next.js', 'Angular', 'Vue', 'Node.js', 'Express', 'FastAPI', 'Django', 'Spring Boot',
      'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Elasticsearch', 'DynamoDB',
      'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Git',
      'Kafka', 'RabbitMQ', 'GraphQL', 'REST', 'gRPC', 'Microservices', 'Linux',
      'PyTorch', 'TensorFlow', 'Scikit-learn', 'LLM', 'LangChain', 'Machine Learning'
    ];
    const detectedSkills = skillCatalog.filter((skill) => {
      const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|[^a-z0-9_])${escaped}([^a-z0-9_]|$)`, 'i');
      return regex.test(clean);
    }).slice(0, 15);

    const sectionHeaders = ['Experience', 'Work Experience', 'Projects', 'Skills', 'Technical Skills', 'Education', 'Certifications'];
    const sections = sectionHeaders.filter((sec) => new RegExp(`\\b${sec}\\b`, 'i').test(clean));

    return {
      headline,
      skills: detectedSkills,
      sections,
      aiSummary: ''
    };
  }

  setAnalysis(aiSummary) {
    if (!this.resume) {
      return this.getStatus();
    }
    const local = this.resume.analysis || this._extractLocalAnalysis(this.resume.text);
    this.resume.analysis = {
      ...local,
      aiSummary: String(aiSummary || '').trim()
    };
    this._saveToDisk();
    logger.info('Resume analysis saved', {
      fileName: this.resume.fileName,
      hasAiSummary: !!this.resume.analysis.aiSummary
    });
    return this.getStatus();
  }

  getPromptContext() {
    if (!this.resume || !this.resume.text) {
      return '';
    }
    const text = this.resume.text.trim();
    if (!text) return '';
    const analysis = this.resume.analysis || this._extractLocalAnalysis(text);
    const analysisLines = [];
    if (analysis.aiSummary) {
      analysisLines.push(`Analyzed Profile Summary:\n${analysis.aiSummary}`);
    } else if (analysis.skills && analysis.skills.length) {
      analysisLines.push(`Detected Key Skills: ${analysis.skills.join(', ')}`);
    }
    const clipped = text.length > MAX_PROMPT_CHARS
      ? `${text.slice(0, MAX_PROMPT_CHARS)}\n...[truncated]`
      : text;
    const summaryBlock = analysisLines.length ? `${analysisLines.join('\n')}\n\n` : '';
    return `\n\n## CANDIDATE RESUME PROFILE (${this.resume.fileName})\nMANDATORY GROUNDING: Tailor every behavioral, experience, project, architecture, and technology answer strictly to this candidate's actual resume below. Reference real roles, projects, tools, and metrics from the resume rather than inventing generic examples.\n\n${summaryBlock}Full Resume Excerpt:\n${clipped}`;
  }

  clearResume() {
    this.resume = null;
    try {
      if (fs.existsSync(this.storagePath)) {
        fs.unlinkSync(this.storagePath);
      }
    } catch (error) {
      logger.warn('Failed to remove resume profile file', { error: error.message });
    }
    logger.info('Resume context cleared');
    return this.getStatus();
  }

  async ingestFile(filePath) {
    if (!filePath || typeof filePath !== 'string') {
      throw new Error('Invalid resume file path');
    }
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File not found: ${resolved}`);
    }

    const ext = path.extname(resolved).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      throw new Error(`Unsupported resume format "${ext}". Supported formats: .pdf, .docx, .txt`);
    }

    let extractedText = '';
    if (ext === '.txt' || ext === '.md') {
      extractedText = fs.readFileSync(resolved, 'utf8');
    } else {
      extractedText = this._parseViaPython(resolved);
      if (!extractedText && ext === '.docx') {
        extractedText = this._parseDocxFallback(resolved);
      }
    }

    const normalized = String(extractedText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!normalized) {
      throw new Error(`Could not extract readable text from ${path.basename(resolved)}`);
    }

    const wordCount = normalized.split(/\s+/).filter(Boolean).length;
    this.resume = {
      fileName: path.basename(resolved),
      fileType: ext.slice(1),
      uploadedAt: new Date().toISOString(),
      charCount: normalized.length,
      wordCount,
      text: normalized,
      analysis: this._extractLocalAnalysis(normalized)
    };
    this._saveToDisk();

    logger.info('Resume ingested successfully', {
      fileName: this.resume.fileName,
      fileType: this.resume.fileType,
      charCount: this.resume.charCount,
      wordCount: this.resume.wordCount
    });

    return this.getStatus();
  }

  ingestCloudResume({ fileName = 'cloud-resume.pdf', fileType = 'pdf', text = '', targetRole = '' } = {}) {
    const normalized = String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!normalized) return this.getStatus();

    const wordCount = normalized.split(/\s+/).filter(Boolean).length;
    const analysis = this._extractLocalAnalysis(normalized);
    if (targetRole && !analysis.headline) analysis.headline = targetRole;
    this.resume = {
      fileName,
      fileType: String(fileType || 'pdf').toLowerCase(),
      uploadedAt: new Date().toISOString(),
      charCount: normalized.length,
      wordCount,
      text: normalized,
      analysis
    };
    this._saveToDisk();
    logger.info('Hydrated resume from Supabase cloud', { fileName, wordCount });
    return this.getStatus();
  }

  _getParserScriptPath() {
    const sourcePath = path.resolve(__dirname, '..', '..', 'scripts', 'parse_document.py');
    return sourcePath.includes('app.asar')
      ? sourcePath.replace('app.asar', 'app.asar.unpacked')
      : sourcePath;
  }

  _getPythonCandidates() {
    const binDir = process.platform === 'win32' ? 'Scripts' : 'bin';
    const ext = process.platform === 'win32' ? '.exe' : '';
    const candidates = [];

    if (process.env.WHISPER_PYTHON && fs.existsSync(process.env.WHISPER_PYTHON)) {
      candidates.push(process.env.WHISPER_PYTHON);
    }

    if (process.resourcesPath) {
      const bundledPy = path.join(process.resourcesPath, 'whisper-runtime', `python${ext}`);
      if (fs.existsSync(bundledPy)) {
        candidates.push(bundledPy);
      }
    }

    const localRuntimePy = path.resolve(__dirname, '..', '..', 'build', 'whisper-runtime', `python${ext}`);
    if (fs.existsSync(localRuntimePy)) {
      candidates.push(localRuntimePy);
    }

    const projectVenvPy = path.resolve(__dirname, '..', '..', '.venv-whisper', binDir, `python${ext}`);
    if (fs.existsSync(projectVenvPy)) {
      candidates.push(projectVenvPy);
    }

    try {
      const { app } = require('electron');
      const userDataVenvPy = path.join(app.getPath('userData'), '.venv-whisper', binDir, `python${ext}`);
      if (fs.existsSync(userDataVenvPy)) {
        candidates.push(userDataVenvPy);
      }
    } catch (_) {
      // ignore outside Electron
    }

    candidates.push(process.platform === 'win32' ? 'python' : 'python3');
    return [...new Set(candidates)];
  }

  _parseViaPython(filePath) {
    const scriptPath = this._getParserScriptPath();
    if (!fs.existsSync(scriptPath)) {
      return '';
    }

    let lastError = null;
    for (const py of this._getPythonCandidates()) {
      const res = spawnSync(py, [scriptPath, filePath], {
        encoding: 'utf8',
        timeout: 20000,
        windowsHide: true
      });
      if (res.error || res.status !== 0 || !res.stdout) {
        lastError = res.error ? res.error.message : (res.stderr || `exit ${res.status}`);
        continue;
      }
      try {
        const parsed = JSON.parse(res.stdout.trim());
        if (parsed && parsed.ok && parsed.text) {
          return parsed.text;
        }
        if (parsed && parsed.error) {
          lastError = parsed.error;
        }
      } catch (e) {
        lastError = e.message;
      }
    }

    if (lastError) {
      logger.warn('Python document parser could not extract file', { filePath, error: lastError });
    }
    return '';
  }

  /**
   * Pure-Node fallback for .docx (ZIP containing word/document.xml) when Python
   * python-docx is unavailable.
   */
  _parseDocxFallback(filePath) {
    try {
      const buf = fs.readFileSync(filePath);
      let offset = 0;
      while (offset + 30 < buf.length) {
        if (buf.readUInt32LE(offset) !== 0x04034b50) break;
        const compression = buf.readUInt16LE(offset + 8);
        const compSize = buf.readUInt32LE(offset + 18);
        const nameLen = buf.readUInt16LE(offset + 26);
        const extraLen = buf.readUInt16LE(offset + 28);
        const nameStart = offset + 30;
        const dataStart = nameStart + nameLen + extraLen;
        const fileName = buf.slice(nameStart, nameStart + nameLen).toString('utf8');
        const compressedData = buf.slice(dataStart, dataStart + compSize);
        if (fileName === 'word/document.xml') {
          const xmlBuf = compression === 8
            ? zlib.inflateRawSync(compressedData)
            : compression === 0
              ? compressedData
              : null;
          if (!xmlBuf) return '';
          const xml = xmlBuf.toString('utf8');
          const paragraphs = xml.split(/<\/w:p>/g).map((p) => {
            const runs = [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]);
            return runs.join('')
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&apos;/g, "'");
          }).filter((line) => line.trim());
          return paragraphs.join('\n');
        }
        offset = dataStart + compSize;
      }
    } catch (error) {
      logger.warn('DOCX JS fallback failed', { error: error.message });
    }
    return '';
  }
}

module.exports = new ResumeService();
