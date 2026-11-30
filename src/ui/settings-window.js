document.addEventListener('DOMContentLoaded', () => {    
    const logger = {
        info: (...args) => console.log('[SettingsWindowUI]', ...args)
    };

    // Get DOM elements
    const minimizeButton = document.getElementById('minimizeButton');
    const closeButton = document.getElementById('closeButton');
    const quitButton = document.getElementById('quitButton');
    const speechProviderSelect = document.getElementById('speechProvider');
    const azureKeyInput = document.getElementById('azureKey');
    const azureRegionInput = document.getElementById('azureRegion');
    const whisperCommandInput = document.getElementById('whisperCommand');
    const whisperModelInput = document.getElementById('whisperModel');
    const whisperLanguageInput = document.getElementById('whisperLanguage');
    const whisperDeviceSelect = document.getElementById('whisperDevice');
    const whisperComputeTypeSelect = document.getElementById('whisperComputeType');
    const whisperCaptureModeSelect = document.getElementById('whisperCaptureMode');
    const whisperResponseTargetSelect = document.getElementById('whisperResponseTarget');
    const whisperSegmentMsInput = document.getElementById('whisperSegmentMs');
    const llmProviderSelect = document.getElementById('llmProvider');
    const openrouterKeyInput = document.getElementById('openrouterKey');
    const openrouterModelInput = document.getElementById('openrouterModel');
    const geminiKeyInput = document.getElementById('geminiKey');
    const testLlmBtn = document.getElementById('testLlmBtn');
    const llmTestStatus = document.getElementById('llmTestStatus');
    const windowGapInput = document.getElementById('windowGap');
    const codingLanguageSelect = document.getElementById('codingLanguage');
    const activeSkillSelect = document.getElementById('activeSkill');
    const iconGrid = document.getElementById('iconGrid');
    const uploadResumeBtn = document.getElementById('uploadResumeBtn');
    const clearResumeBtn = document.getElementById('clearResumeBtn');
    const resumeStatusLabel = document.getElementById('resumeStatusLabel');
    const resumeStatusMeta = document.getElementById('resumeStatusMeta');
    const resumePreview = document.getElementById('resumePreview');

    // Check if window.api exists
    if (!window.api) {
        console.error('window.api not available');
        return;
    }

    // Request current settings when window opens
    const requestCurrentSettings = () => {
        if (window.electronAPI && window.electronAPI.getSettings) {
            window.electronAPI.getSettings().then(settings => {
                loadSettingsIntoUI(settings);
            }).catch(error => {
                console.error('Failed to get settings:', error);
            });
        }
    };

    // Minimize button handler
    if (minimizeButton) {
        minimizeButton.addEventListener('click', () => {
            if (window.electronAPI && window.electronAPI.minimizeWindow) {
                window.electronAPI.minimizeWindow();
            }
        });
    }

    // Close button handler
    if (closeButton) {
        closeButton.addEventListener('click', () => {
            window.api.send('close-settings');
        });
    }

    // Quit button handler with multiple attempts
    if (quitButton) {
        quitButton.addEventListener('click', () => {
            try {
                // Try multiple ways to quit the app
                if (window.api && window.api.send) {
                    window.api.send('quit-app');
                }
                
                // Also try the electron API if available
                if (window.electronAPI && window.electronAPI.quit) {
                    window.electronAPI.quit();
                }
                
                // Fallback: close the window
                setTimeout(() => {
                    window.close();
                }, 500);
                
            } catch (error) {
                console.error('Error quitting app:', error);
                window.close();
            }
        });
    }

    // Function to load settings into UI
    const loadSettingsIntoUI = (settings) => {
        if (settings.speechProvider && speechProviderSelect) speechProviderSelect.value = settings.speechProvider;
        // Always set the input value, even if empty, so the user sees what's
        // currently configured (including env-derived defaults). Previously
        // empty strings were skipped which left stale UI values.
        if (azureKeyInput) azureKeyInput.value = settings.azureKey || '';
        if (azureRegionInput) azureRegionInput.value = settings.azureRegion || '';
        if (whisperCommandInput) whisperCommandInput.value = settings.whisperCommand || '';
        if (whisperModelInput) whisperModelInput.value = settings.whisperModel || 'small.en';
        if (whisperLanguageInput) whisperLanguageInput.value = settings.whisperLanguage || 'en';
        if (whisperDeviceSelect) whisperDeviceSelect.value = settings.whisperDevice || 'auto';
        if (whisperComputeTypeSelect) whisperComputeTypeSelect.value = settings.whisperComputeType || 'auto';
        if (whisperCaptureModeSelect) whisperCaptureModeSelect.value = settings.whisperCaptureMode || 'vad';
        if (whisperResponseTargetSelect) whisperResponseTargetSelect.value = settings.whisperResponseTarget || 'both';
        if (whisperSegmentMsInput) whisperSegmentMsInput.value = settings.whisperSegmentMs || '';
        if (llmProviderSelect) llmProviderSelect.value = settings.llmProvider || 'openrouter';
        if (openrouterKeyInput) openrouterKeyInput.value = '';
        if (openrouterModelInput) openrouterModelInput.value = settings.openrouterModel || 'auto';
        if (geminiKeyInput) geminiKeyInput.value = '';
        const managedAiLabel = document.getElementById('managedAiLabel');
        const managedAiDesc = document.getElementById('managedAiDesc');
        if (managedAiLabel && managedAiDesc) {
            if (settings.managedAiReady || settings.llmConfigured) {
                managedAiLabel.textContent = 'Built-in Backend AI Ready';
                managedAiDesc.textContent = 'API credentials are secured in the backend — no setup needed';
            } else {
                managedAiLabel.textContent = 'Backend AI Not Configured';
                managedAiDesc.textContent = 'Expand Advanced below to add your own API key';
            }
        }
        if (windowGapInput) windowGapInput.value = settings.windowGap || '';

        // Set C++ as default if no coding language is specified
        if (codingLanguageSelect) {
            codingLanguageSelect.value = settings.codingLanguage || 'cpp';
        }

        if (settings.activeSkill && activeSkillSelect) activeSkillSelect.value = settings.activeSkill;

        // Handle icon selection
        const selectedIcon = settings.selectedIcon || settings.appIcon || 'medha';
        if (selectedIcon && iconGrid) {
            const iconOptions = iconGrid.querySelectorAll('.icon-option');
            iconOptions.forEach(option => {
                if (option.dataset.icon === selectedIcon) {
                    option.classList.add('selected');
                } else {
                    option.classList.remove('selected');
                }
            });
        }

        updateSpeechFieldStates();
        updateLlmFieldStates();
    };

    // Load settings when window opens
    window.api.receive('load-settings', (settings) => {
        loadSettingsIntoUI(settings);
    });

    // Listen for settings window shown event
    if (window.electronAPI && window.electronAPI.receive) {
        window.electronAPI.receive('settings-window-shown', () => {
            requestCurrentSettings();
        });

    // Listen for coding language changes from other windows via helper
    window.electronAPI.onCodingLanguageChanged((event, data) => {
            if (data && data.language && codingLanguageSelect) {
                codingLanguageSelect.value = data.language;
                console.log('Language updated from overlay window:', data.language);
            }
    });
    }

    // Save settings helper function
    const saveSettings = () => {
        const settings = {};
        if (speechProviderSelect) settings.speechProvider = speechProviderSelect.value;
        if (azureKeyInput) settings.azureKey = azureKeyInput.value;
        if (azureRegionInput) settings.azureRegion = azureRegionInput.value;
        if (whisperCommandInput) settings.whisperCommand = whisperCommandInput.value;
        if (whisperModelInput) settings.whisperModel = whisperModelInput.value;
        if (whisperLanguageInput) settings.whisperLanguage = whisperLanguageInput.value;
        if (whisperDeviceSelect) settings.whisperDevice = whisperDeviceSelect.value;
        if (whisperComputeTypeSelect) settings.whisperComputeType = whisperComputeTypeSelect.value;
        if (whisperCaptureModeSelect) settings.whisperCaptureMode = whisperCaptureModeSelect.value;
        if (whisperResponseTargetSelect) settings.whisperResponseTarget = whisperResponseTargetSelect.value;
        if (whisperSegmentMsInput) settings.whisperSegmentMs = whisperSegmentMsInput.value;
        if (llmProviderSelect) settings.llmProvider = llmProviderSelect.value;
        if (openrouterKeyInput && openrouterKeyInput.value.trim()) settings.openrouterKey = openrouterKeyInput.value.trim();
        if (openrouterModelInput) settings.openrouterModel = openrouterModelInput.value;
        if (geminiKeyInput && geminiKeyInput.value.trim()) settings.geminiKey = geminiKeyInput.value.trim();
        if (windowGapInput) settings.windowGap = windowGapInput.value;
        if (codingLanguageSelect) settings.codingLanguage = codingLanguageSelect.value;
        if (activeSkillSelect) settings.activeSkill = activeSkillSelect.value;
        
        window.api.send('save-settings', settings);
    };

    const updateLlmFieldStates = () => {
        const provider = llmProviderSelect ? llmProviderSelect.value : 'openrouter';
        const openrouterGroup = document.getElementById('openrouterFields');
        const geminiGroup = document.getElementById('geminiFields');
        if (openrouterGroup) openrouterGroup.style.display = provider === 'openrouter' ? '' : 'none';
        if (geminiGroup) geminiGroup.style.display = provider === 'gemini' ? '' : 'none';
    };

    const updateSpeechFieldStates = () => {
        const provider = speechProviderSelect ? speechProviderSelect.value : 'azure';

        // Show/hide provider-specific field groups instead of just disabling
        // them. This keeps the settings UI clean — only the relevant fields
        // for the selected provider are visible.
        const azureGroup = document.getElementById('azureFields');
        const whisperGroup = document.getElementById('whisperFields');
        const azureNote = document.getElementById('azureFieldsNote');

        if (azureGroup) {
            azureGroup.style.display = provider === 'azure' ? '' : 'none';
        }
        if (whisperGroup) {
            whisperGroup.style.display = provider === 'whisper' ? '' : 'none';
        }
        if (azureNote) {
            azureNote.style.display = provider === 'azure' ? '' : 'none';
        }

        // Also toggle disabled attribute for any leftover direct field refs
        [azureKeyInput, azureRegionInput].forEach(input => {
            if (input) input.disabled = provider !== 'azure';
        });
        [whisperCommandInput, whisperModelInput, whisperLanguageInput, whisperDeviceSelect,
            whisperComputeTypeSelect, whisperCaptureModeSelect, whisperResponseTargetSelect, whisperSegmentMsInput].forEach(input => {
            if (input) input.disabled = provider !== 'whisper';
        });
    };

    // Add event listeners for all inputs
    const inputs = [
        azureKeyInput,
        azureRegionInput,
        whisperCommandInput,
        whisperModelInput,
        whisperLanguageInput,
        whisperDeviceSelect,
        whisperComputeTypeSelect,
        whisperCaptureModeSelect,
        whisperResponseTargetSelect,
        whisperSegmentMsInput,
        openrouterKeyInput,
        openrouterModelInput,
        geminiKeyInput,
        windowGapInput
    ];

    inputs.forEach(input => {
        if (input) {
            input.addEventListener('change', saveSettings);
            input.addEventListener('blur', saveSettings);
        }
    });

    if (llmProviderSelect) {
        llmProviderSelect.addEventListener('change', () => {
            updateLlmFieldStates();
            saveSettings();
        });
    }

    if (testLlmBtn) {
        testLlmBtn.addEventListener('click', async () => {
            saveSettings();
            const customOrKey = openrouterKeyInput ? openrouterKeyInput.value.trim() : '';
            const customGemKey = geminiKeyInput ? geminiKeyInput.value.trim() : '';
            const hasCustom = !!(customOrKey || customGemKey);
            const provider = llmProviderSelect ? llmProviderSelect.value : 'openrouter';
            if (llmTestStatus) {
                llmTestStatus.textContent = 'Testing backend AI connection...';
                llmTestStatus.style.color = '#fbbf24';
            }
            testLlmBtn.disabled = true;
            try {
                const payload = hasCustom
                    ? (customOrKey
                        ? {
                            provider: 'openrouter',
                            apiKey: customOrKey,
                            model: openrouterModelInput ? openrouterModelInput.value.trim() : 'auto'
                        }
                        : {
                            provider: 'gemini',
                            apiKey: customGemKey
                        })
                    : {};
                const res = window.electronAPI && window.electronAPI.testLLMConnection
                    ? await window.electronAPI.testLLMConnection(payload)
                    : await window.electronAPI.testGeminiConnection(payload);
                if (llmTestStatus) {
                    if (res && res.success) {
                        llmTestStatus.textContent = `Connected (${res.model || res.provider || provider}, ${res.latency || 0}ms)`;
                        llmTestStatus.style.color = '#4ade80';
                    } else {
                        llmTestStatus.textContent = (res && res.error) || 'Connection failed';
                        llmTestStatus.style.color = '#f87171';
                    }
                }
            } catch (err) {
                if (llmTestStatus) {
                    llmTestStatus.textContent = err.message || 'Test failed';
                    llmTestStatus.style.color = '#f87171';
                }
            } finally {
                testLlmBtn.disabled = false;
            }
        });
    }

    if (speechProviderSelect) {
        speechProviderSelect.addEventListener('change', () => {
            updateSpeechFieldStates();
            saveSettings();
        });
    }

    // Language selection handler
    if (codingLanguageSelect) {
        codingLanguageSelect.addEventListener('change', (e) => {
            const lang = e.target.value;
            // use electronAPI so main broadcast is consistent
            if (window.electronAPI && window.electronAPI.saveSettings) {
                window.electronAPI.saveSettings({ codingLanguage: lang });
            } else {
                // fallback
                saveSettings();
            }
        });
    }

    // Skill selection handler
    if (activeSkillSelect) {
        activeSkillSelect.addEventListener('change', (e) => {
            saveSettings();
            // Also update the main window
            window.api.send('update-skill', e.target.value);
        });
    }

    // Resume UI management
    const renderResumeStatus = (status) => {
        if (!resumeStatusLabel || !resumeStatusMeta) return;
        if (status && status.analyzing) {
            resumeStatusLabel.textContent = `Analyzing ${status.fileName || 'resume'}…`;
            resumeStatusMeta.textContent = `${status.wordCount || 0} words extracted — building candidate interview profile…`;
            if (clearResumeBtn) clearResumeBtn.style.display = '';
            return;
        }
        if (status && status.loaded) {
            resumeStatusLabel.textContent = `${status.fileName} (${status.fileType.toUpperCase()})`;
            const skills = status.analysis?.skills?.length ? ` · Skills: ${status.analysis.skills.slice(0, 8).join(', ')}` : '';
            resumeStatusMeta.textContent = `${status.wordCount} words analyzed & active for interview answers${skills}`;
            if (clearResumeBtn) clearResumeBtn.style.display = '';
            if (resumePreview) {
                resumePreview.style.display = '';
                resumePreview.textContent = status.analysis?.aiSummary || status.preview || '';
            }
        } else {
            resumeStatusLabel.textContent = 'No resume uploaded';
            resumeStatusMeta.textContent = 'Upload your resume (.pdf, .docx, .txt) to analyze it and tailor interview answers';
            if (clearResumeBtn) clearResumeBtn.style.display = 'none';
            if (resumePreview) {
                resumePreview.style.display = 'none';
                resumePreview.textContent = '';
            }
        }
    };

    if (window.electronAPI && window.electronAPI.getResumeStatus) {
        window.electronAPI.getResumeStatus().then(renderResumeStatus).catch(() => {});
    }
    if (window.electronAPI && window.electronAPI.receive) {
        window.electronAPI.receive('resume-updated', (_event, status) => {
            renderResumeStatus(status);
        });
    }
    if (uploadResumeBtn && window.electronAPI && window.electronAPI.uploadResume) {
        uploadResumeBtn.addEventListener('click', async () => {
            uploadResumeBtn.disabled = true;
            try {
                const res = await window.electronAPI.uploadResume();
                if (res && res.status) renderResumeStatus(res.status);
                if (res && !res.canceled && !res.success && res.error && resumeStatusMeta) {
                    resumeStatusMeta.textContent = `Upload failed: ${res.error}`;
                }
            } catch (e) {
                if (resumeStatusMeta) resumeStatusMeta.textContent = `Upload failed: ${e.message}`;
            } finally {
                uploadResumeBtn.disabled = false;
            }
        });
    }
    if (clearResumeBtn && window.electronAPI && window.electronAPI.clearResume) {
        clearResumeBtn.addEventListener('click', async () => {
            const res = await window.electronAPI.clearResume();
            if (res && res.status) renderResumeStatus(res.status);
        });
    }

    updateSpeechFieldStates();
    updateLlmFieldStates();

    // Initialize icon grid with correct paths
    const initializeIconGrid = () => {
        if (!iconGrid) return;

        const icons = [
            { key: 'medha', name: 'Medha-one', src: './assests/icons/medha.png' },
            { key: 'terminal', name: 'Terminal', src: './assests/icons/terminal.png' },
            { key: 'activity', name: 'Activity', src: './assests/icons/activity.png' },
            { key: 'settings', name: 'Settings', src: './assests/icons/settings.png' }
        ];

        iconGrid.innerHTML = '';

        icons.forEach(icon => {
            const iconElement = document.createElement('div');
            iconElement.className = 'icon-option';
            iconElement.dataset.icon = icon.key;
            
            const img = document.createElement('img');
            img.src = icon.src;
            img.alt = icon.name;
            img.onload = () => {
                logger.info('Icon loaded successfully:', icon.src);
            };
            img.onerror = () => {
                console.error('Failed to load icon:', icon.src);
                // Try alternative paths
                const altPaths = [
                    `./assests/${icon.key}.png`,
                    `./assets/icons/${icon.key}.png`,
                    `./assets/${icon.key}.png`
                ];
                
                let pathIndex = 0;
                const tryNextPath = () => {
                    if (pathIndex < altPaths.length) {
                        img.src = altPaths[pathIndex];
                        pathIndex++;
                    } else {
                        img.style.display = 'none';
                        console.error('All icon paths failed for:', icon.key);
                    }
                };
                
                img.onload = () => {
                    logger.info('Icon loaded with alternative path:', img.src);
                };
                
                img.onerror = tryNextPath;
                tryNextPath();
            };
            
            const label = document.createElement('div');
            label.textContent = icon.name;
            
            iconElement.appendChild(img);
            iconElement.appendChild(label);
            
            // Click handler for icon selection
            iconElement.addEventListener('click', () => {                
                // Remove selection from all icons
                iconGrid.querySelectorAll('.icon-option').forEach(opt => {
                    opt.classList.remove('selected');
                });
                
                // Add selection to clicked icon
                iconElement.classList.add('selected');
                
                // Save the selection - this should trigger the app icon change
                window.api.send('save-settings', { selectedIcon: icon.key });
                
                // Show visual feedback
                iconElement.style.transform = 'scale(0.95)';
                setTimeout(() => {
                    iconElement.style.transform = 'scale(1)';
                }, 100);
            });
            
            iconGrid.appendChild(iconElement);
        });
    };

    // Initialize icon grid
    initializeIconGrid();

    // Request settings on load
    setTimeout(() => {
        requestCurrentSettings();
    }, 200);

    // ESC key to close
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            window.api.send('close-settings');
        }
    });
}); 
