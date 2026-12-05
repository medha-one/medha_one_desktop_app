document.addEventListener('DOMContentLoaded', () => {    
    if (window.MedhaStealthUI) {
        window.MedhaStealthUI.installStealthCursor();
        window.MedhaStealthUI.enableStealthDrag(['.settings-header']);
        window.MedhaStealthUI.enhanceStealthSelects(document);
        window.MedhaStealthUI.enhanceStealthDatalists(document);
    }

    const logger = {
        info: (...args) => console.log('[SettingsWindowUI]', ...args)
    };

    // Get DOM elements
    const minimizeButton = document.getElementById('minimizeButton');
    const closeButton = document.getElementById('closeButton');
    const quitButton = document.getElementById('quitButton');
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
    const accountUserLabel = document.getElementById('accountUserLabel');
    const accountUserMeta = document.getElementById('accountUserMeta');
    const accountRealtimeBadge = document.getElementById('accountRealtimeBadge');
    const accountPlanBadge = document.getElementById('accountPlanBadge');
    const accountSignInBtn = document.getElementById('accountSignInBtn');
    const accountSyncNowBtn = document.getElementById('accountSyncNowBtn');
    const accountWebAppBtn = document.getElementById('accountWebAppBtn');
    const accountSignOutBtn = document.getElementById('accountSignOutBtn');
    const accountDetailsPanel = document.getElementById('accountDetailsPanel');
    const accountFullNameInput = document.getElementById('accountFullName');
    const accountTargetRoleInput = document.getElementById('accountTargetRole');
    const accountExperienceLevelSelect = document.getElementById('accountExperienceLevel');
    const accountTargetCompaniesInput = document.getElementById('accountTargetCompanies');
    const accountSyncMeta = document.getElementById('accountSyncMeta');
    const accountSaveStatus = document.getElementById('accountSaveStatus');
    const saveAccountDetailsBtn = document.getElementById('saveAccountDetailsBtn');
    const accountAuthPanel = document.getElementById('accountAuthPanel');
    const settingsAuthGoogleBtn = document.getElementById('settingsAuthGoogleBtn');
    const settingsAuthTabLogin = document.getElementById('settingsAuthTabLogin');
    const settingsAuthTabSignup = document.getElementById('settingsAuthTabSignup');
    const settingsAuthCredWrap = document.getElementById('settingsAuthCredWrap');
    const settingsAuthNameWrap = document.getElementById('settingsAuthNameWrap');
    const settingsAuthNameInput = document.getElementById('settingsAuthName');
    const settingsAuthEmailInput = document.getElementById('settingsAuthEmail');
    const settingsAuthPasswordInput = document.getElementById('settingsAuthPassword');
    const settingsAuthTogglePwd = document.getElementById('settingsAuthTogglePwd');
    const settingsAuthSubmitBtn = document.getElementById('settingsAuthSubmitBtn');
    const settingsAuthOtpWrap = document.getElementById('settingsAuthOtpWrap');
    const settingsAuthOtpEmail = document.getElementById('settingsAuthOtpEmail');
    const settingsAuthOtpCodeInput = document.getElementById('settingsAuthOtpCode');
    const settingsAuthBackLoginBtn = document.getElementById('settingsAuthBackLoginBtn');
    const settingsAuthResendOtpBtn = document.getElementById('settingsAuthResendOtpBtn');
    const settingsAuthVerifyOtpBtn = document.getElementById('settingsAuthVerifyOtpBtn');
    const settingsAuthStatus = document.getElementById('settingsAuthStatus');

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
            if (window.electronAPI.getAccountDetails) {
                window.electronAPI.getAccountDetails().then(renderAccountStatus).catch(() => {});
            } else if (window.electronAPI.authGetStatus) {
                window.electronAPI.authGetStatus().then(renderAccountStatus).catch(() => {});
            }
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
        const settings = { speechProvider: 'whisper' };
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

    // Add event listeners for all inputs
    const inputs = [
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

    // Account & Cloud Sync status (real-time)
    const setValIfIdle = (el, val) => {
        if (!el || document.activeElement === el) return;
        el.value = val || '';
    };

    const renderAccountStatus = (auth) => {
        if (!accountUserLabel || !accountUserMeta) return;
        const user = auth && auth.authenticated ? auth.user : null;
        const profile = auth && auth.profile ? auth.profile : null;
        const summary = auth && auth.cloudSummary ? auth.cloudSummary : null;

        if (user) {
            accountUserLabel.textContent = user.fullName || user.email || 'Signed in';
            const providerLabel = user.provider ? `via ${user.provider}` : 'Supabase Cloud Sync';
            const verifiedStr = user.isVerified ? ' · Verified' : '';
            accountUserMeta.textContent = `${user.email || ''} (${providerLabel}${verifiedStr})`.trim();

            if (accountRealtimeBadge) {
                accountRealtimeBadge.style.display = '';
                accountRealtimeBadge.textContent = auth.realtimeConnected ? '● Live Sync' : '● Connected';
                accountRealtimeBadge.style.color = auth.realtimeConnected ? '#4ade80' : '#93c5fd';
            }
            if (accountPlanBadge) {
                accountPlanBadge.style.display = '';
                accountPlanBadge.textContent = (user.planType || 'starter').toUpperCase();
            }

            if (accountSignInBtn) accountSignInBtn.style.display = 'none';
            if (accountSyncNowBtn) accountSyncNowBtn.style.display = 'inline-flex';
            if (accountWebAppBtn) accountWebAppBtn.style.display = 'inline-flex';
            if (accountSignOutBtn) accountSignOutBtn.style.display = 'inline-flex';
            if (accountAuthPanel) accountAuthPanel.style.display = 'none';
            if (accountDetailsPanel) accountDetailsPanel.style.display = '';

            setValIfIdle(accountFullNameInput, user.fullName || '');
            setValIfIdle(accountTargetRoleInput, profile?.target_role || 'Software Engineer');
            if (accountExperienceLevelSelect && document.activeElement !== accountExperienceLevelSelect) {
                const lvl = profile?.experience_level || 'Mid-Level';
                const hasOpt = Array.from(accountExperienceLevelSelect.options).some((o) => o.value === lvl);
                accountExperienceLevelSelect.value = hasOpt ? lvl : 'Mid-Level';
            }
            setValIfIdle(accountTargetCompaniesInput, profile?.target_companies || '');

            if (accountSyncMeta) {
                const resumeLabel = summary?.resume?.name ? `${summary.resume.name}` : 'None';
                const qCount = Number(summary?.questionCount || 0);
                const sCount = Number(summary?.sessionCount || 0);
                const syncedAt = summary?.lastSyncedAt
                    ? new Date(summary.lastSyncedAt).toLocaleTimeString()
                    : 'Just now';
                accountSyncMeta.textContent = `Resume: ${resumeLabel} · Questions: ${qCount} · Sessions: ${sCount} · Synced: ${syncedAt}`;
            }
        } else {
            accountUserLabel.textContent = 'Not signed in';
            accountUserMeta.textContent = 'Sign in with Email or Google to connect to the Web App & sync your resume and history';
            if (accountRealtimeBadge) accountRealtimeBadge.style.display = 'none';
            if (accountPlanBadge) accountPlanBadge.style.display = 'none';
            if (accountSignInBtn) accountSignInBtn.style.display = 'inline-flex';
            if (accountSyncNowBtn) accountSyncNowBtn.style.display = 'none';
            if (accountWebAppBtn) accountWebAppBtn.style.display = 'none';
            if (accountSignOutBtn) accountSignOutBtn.style.display = 'none';
            if (accountDetailsPanel) accountDetailsPanel.style.display = 'none';
        }
    };

    if (window.electronAPI && window.electronAPI.getAccountDetails) {
        window.electronAPI.getAccountDetails().then(renderAccountStatus).catch(() => {});
    } else if (window.electronAPI && window.electronAPI.authGetStatus) {
        window.electronAPI.authGetStatus().then(renderAccountStatus).catch(() => {});
    }
    if (window.electronAPI && window.electronAPI.onAuthStateChanged) {
        window.electronAPI.onAuthStateChanged((auth) => renderAccountStatus(auth));
    }
    if (window.electronAPI && window.electronAPI.onAccountDetailsUpdated) {
        window.electronAPI.onAccountDetailsUpdated((details) => renderAccountStatus(details));
    }
    let settingsAuthMode = 'login';
    let settingsPendingEmail = '';

    const setSettingsAuthStatus = (tone, message) => {
        if (!settingsAuthStatus) return;
        settingsAuthStatus.textContent = message || '';
        if (tone === 'error') {
            settingsAuthStatus.style.color = '#f87171';
        } else if (tone === 'ok') {
            settingsAuthStatus.style.color = '#4ade80';
        } else if (tone === 'pending') {
            settingsAuthStatus.style.color = '#fbbf24';
        } else {
            settingsAuthStatus.style.color = 'rgba(255, 255, 255, 0.72)';
        }
    };

    const setSettingsAuthMode = (mode) => {
        settingsAuthMode = mode === 'signup' ? 'signup' : 'login';
        const isSignup = settingsAuthMode === 'signup';
        if (settingsAuthTabLogin) {
            settingsAuthTabLogin.style.background = isSignup ? 'rgba(255,255,255,0.06)' : 'rgba(96,165,250,0.22)';
            settingsAuthTabLogin.style.borderColor = isSignup ? 'rgba(255,255,255,0.12)' : 'rgba(96,165,250,0.45)';
        }
        if (settingsAuthTabSignup) {
            settingsAuthTabSignup.style.background = isSignup ? 'rgba(96,165,250,0.22)' : 'rgba(255,255,255,0.06)';
            settingsAuthTabSignup.style.borderColor = isSignup ? 'rgba(96,165,250,0.45)' : 'rgba(255,255,255,0.12)';
        }
        if (settingsAuthNameWrap) settingsAuthNameWrap.style.display = isSignup ? '' : 'none';
        if (settingsAuthCredWrap) settingsAuthCredWrap.style.display = 'flex';
        if (settingsAuthOtpWrap) settingsAuthOtpWrap.style.display = 'none';
        if (settingsAuthSubmitBtn) {
            settingsAuthSubmitBtn.innerHTML = isSignup
                ? '<i class="fas fa-user-plus"></i> Create Account'
                : '<i class="fas fa-right-to-bracket"></i> Log In to Supabase';
        }
        setSettingsAuthStatus('', '');
    };

    const showSettingsOtpStep = (email) => {
        settingsPendingEmail = email || settingsPendingEmail;
        if (settingsAuthOtpEmail) settingsAuthOtpEmail.textContent = settingsPendingEmail || 'your email';
        if (settingsAuthCredWrap) settingsAuthCredWrap.style.display = 'none';
        if (settingsAuthOtpWrap) settingsAuthOtpWrap.style.display = 'flex';
        if (settingsAuthOtpCodeInput) {
            settingsAuthOtpCodeInput.value = '';
            setTimeout(() => settingsAuthOtpCodeInput.focus(), 40);
        }
    };

    const refreshAccountDetailsFromMain = async () => {
        if (window.electronAPI && window.electronAPI.getAccountDetails) {
            const details = await window.electronAPI.getAccountDetails();
            renderAccountStatus(details);
            return details;
        }
        return null;
    };

    const verifySettingsSupabaseConnection = async () => {
        if (!window.electronAPI || !window.electronAPI.authCheckConnection) return;
        setSettingsAuthStatus('pending', 'Connecting to Supabase…');
        try {
            const conn = await window.electronAPI.authCheckConnection();
            if (conn && conn.ok && conn.reachable) {
                let host = conn.supabaseUrl || '';
                try {
                    host = new URL(conn.supabaseUrl).hostname;
                } catch (_) {}
                if (settingsAuthGoogleBtn && conn.providers && conn.providers.google === false) {
                    settingsAuthGoogleBtn.style.display = 'none';
                } else if (settingsAuthGoogleBtn) {
                    settingsAuthGoogleBtn.style.display = '';
                }
                setSettingsAuthStatus('ok', `Connected to Supabase (${host}${conn.environment ? ' · ' + conn.environment : ''})`);
            } else {
                setSettingsAuthStatus('error', (conn && conn.error) || 'Could not reach Supabase.');
            }
        } catch (err) {
            setSettingsAuthStatus('error', err.message || 'Could not reach Supabase.');
        }
    };

    if (accountSignInBtn) {
        accountSignInBtn.addEventListener('click', () => {
            if (!accountAuthPanel) {
                if (window.electronAPI && window.electronAPI.showOnboarding) {
                    window.electronAPI.showOnboarding();
                }
                return;
            }
            const isOpen = accountAuthPanel.style.display !== 'none';
            if (isOpen) {
                accountAuthPanel.style.display = 'none';
            } else {
                accountAuthPanel.style.display = 'block';
                setSettingsAuthMode(settingsAuthMode);
                verifySettingsSupabaseConnection();
                try {
                    accountAuthPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                } catch (_) {}
                if (settingsAuthEmailInput) setTimeout(() => settingsAuthEmailInput.focus(), 40);
            }
        });
    }

    if (settingsAuthTabLogin) {
        settingsAuthTabLogin.addEventListener('click', () => setSettingsAuthMode('login'));
    }
    if (settingsAuthTabSignup) {
        settingsAuthTabSignup.addEventListener('click', () => setSettingsAuthMode('signup'));
    }
    if (settingsAuthTogglePwd && settingsAuthPasswordInput) {
        settingsAuthTogglePwd.addEventListener('click', () => {
            const show = settingsAuthPasswordInput.type === 'password';
            settingsAuthPasswordInput.type = show ? 'text' : 'password';
            settingsAuthTogglePwd.innerHTML = show
                ? '<i class="fas fa-eye-slash"></i>'
                : '<i class="fas fa-eye"></i>';
        });
    }

    const submitSettingsAuth = async () => {
        if (!window.electronAPI) return;
        const email = settingsAuthEmailInput ? settingsAuthEmailInput.value.trim() : '';
        const password = settingsAuthPasswordInput ? settingsAuthPasswordInput.value : '';
        const fullName = settingsAuthNameInput ? settingsAuthNameInput.value.trim() : '';

        if (!email || !email.includes('@')) {
            setSettingsAuthStatus('error', 'Please enter a valid email address.');
            return;
        }
        if (!password || password.length < 6) {
            setSettingsAuthStatus('error', 'Password must be at least 6 characters.');
            return;
        }

        if (settingsAuthSubmitBtn) settingsAuthSubmitBtn.disabled = true;
        setSettingsAuthStatus(
            'pending',
            settingsAuthMode === 'signup' ? 'Creating Supabase account…' : 'Signing in with Supabase…'
        );

        try {
            const res = settingsAuthMode === 'signup'
                ? await window.electronAPI.authSignUp({ email, password, fullName })
                : await window.electronAPI.authSignIn({ email, password });

            if (res && res.ok && res.authenticated) {
                setSettingsAuthStatus('ok', 'Connected to Supabase & Web App!');
                await refreshAccountDetailsFromMain();
                return;
            }
            if (res && (res.needsEmailVerification || res.needsVerification)) {
                showSettingsOtpStep(email);
                setSettingsAuthStatus('pending', res.message || 'Check your email for a verification code.');
                return;
            }
            const errMsg = (res && res.error) || 'Authentication failed.';
            if (/already exists/i.test(errMsg)) {
                setSettingsAuthMode('login');
            }
            setSettingsAuthStatus('error', errMsg);
        } catch (err) {
            setSettingsAuthStatus('error', err.message || 'Authentication failed.');
        } finally {
            if (settingsAuthSubmitBtn) settingsAuthSubmitBtn.disabled = false;
        }
    };

    if (settingsAuthSubmitBtn) {
        settingsAuthSubmitBtn.addEventListener('click', submitSettingsAuth);
    }
    if (settingsAuthPasswordInput) {
        settingsAuthPasswordInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitSettingsAuth();
            }
        });
    }

    const submitSettingsOtp = async () => {
        if (!window.electronAPI || !window.electronAPI.authVerifyOtp) return;
        const token = settingsAuthOtpCodeInput ? settingsAuthOtpCodeInput.value.trim() : '';
        if (!token) {
            setSettingsAuthStatus('error', 'Enter the verification code from your email.');
            return;
        }
        if (settingsAuthVerifyOtpBtn) settingsAuthVerifyOtpBtn.disabled = true;
        setSettingsAuthStatus('pending', 'Verifying code with Supabase…');
        try {
            const res = await window.electronAPI.authVerifyOtp({
                email: settingsPendingEmail,
                token,
                type: 'signup'
            });
            if (res && res.ok && res.authenticated) {
                setSettingsAuthStatus('ok', 'Verified & connected to Supabase!');
                await refreshAccountDetailsFromMain();
                return;
            }
            setSettingsAuthStatus('error', (res && res.error) || 'Verification failed.');
        } catch (err) {
            setSettingsAuthStatus('error', err.message || 'Verification failed.');
        } finally {
            if (settingsAuthVerifyOtpBtn) settingsAuthVerifyOtpBtn.disabled = false;
        }
    };

    if (settingsAuthVerifyOtpBtn) {
        settingsAuthVerifyOtpBtn.addEventListener('click', submitSettingsOtp);
    }
    if (settingsAuthOtpCodeInput) {
        settingsAuthOtpCodeInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitSettingsOtp();
            }
        });
    }
    if (settingsAuthResendOtpBtn) {
        settingsAuthResendOtpBtn.addEventListener('click', async () => {
            if (!window.electronAPI || !window.electronAPI.authResendOtp || !settingsPendingEmail) return;
            settingsAuthResendOtpBtn.disabled = true;
            setSettingsAuthStatus('pending', 'Resending verification email…');
            try {
                const res = await window.electronAPI.authResendOtp(settingsPendingEmail);
                setSettingsAuthStatus(res && res.ok ? 'ok' : 'error', (res && (res.message || res.error)) || 'Resent.');
            } catch (err) {
                setSettingsAuthStatus('error', err.message || 'Failed to resend code.');
            } finally {
                settingsAuthResendOtpBtn.disabled = false;
            }
        });
    }
    if (settingsAuthBackLoginBtn) {
        settingsAuthBackLoginBtn.addEventListener('click', () => setSettingsAuthMode('login'));
    }
    if (settingsAuthGoogleBtn) {
        settingsAuthGoogleBtn.addEventListener('click', async () => {
            if (!window.electronAPI || !window.electronAPI.authWithGoogle) return;
            settingsAuthGoogleBtn.disabled = true;
            setSettingsAuthStatus('pending', 'Complete Google sign-in in your browser…');
            try {
                const res = await window.electronAPI.authWithGoogle();
                if (res && res.ok && res.authenticated) {
                    setSettingsAuthStatus('ok', 'Connected with Google & Web App!');
                    await refreshAccountDetailsFromMain();
                    return;
                }
                setSettingsAuthStatus('error', (res && res.error) || 'Google sign-in failed or was cancelled.');
            } catch (err) {
                setSettingsAuthStatus('error', err.message || 'Google sign-in failed.');
            } finally {
                settingsAuthGoogleBtn.disabled = false;
            }
        });
    }
    if (accountSyncNowBtn && window.electronAPI && window.electronAPI.syncCloud) {
        accountSyncNowBtn.addEventListener('click', async () => {
            accountSyncNowBtn.disabled = true;
            if (accountSaveStatus) {
                accountSaveStatus.textContent = 'Syncing…';
                accountSaveStatus.style.color = '#fbbf24';
            }
            try {
                const res = await window.electronAPI.syncCloud();
                if (res && res.auth) renderAccountStatus(res.auth);
                if (accountSaveStatus) {
                    accountSaveStatus.textContent = 'Synced with Supabase & Web App';
                    accountSaveStatus.style.color = '#4ade80';
                }
            } catch (e) {
                if (accountSaveStatus) {
                    accountSaveStatus.textContent = e.message || 'Sync failed';
                    accountSaveStatus.style.color = '#f87171';
                }
            } finally {
                accountSyncNowBtn.disabled = false;
            }
        });
    }
    if (saveAccountDetailsBtn && window.electronAPI && window.electronAPI.updateAccountDetails) {
        saveAccountDetailsBtn.addEventListener('click', async () => {
            saveAccountDetailsBtn.disabled = true;
            if (accountSaveStatus) {
                accountSaveStatus.textContent = 'Saving & syncing…';
                accountSaveStatus.style.color = '#fbbf24';
            }
            try {
                const res = await window.electronAPI.updateAccountDetails({
                    fullName: accountFullNameInput ? accountFullNameInput.value.trim() : undefined,
                    targetRole: accountTargetRoleInput ? accountTargetRoleInput.value.trim() : undefined,
                    experienceLevel: accountExperienceLevelSelect ? accountExperienceLevelSelect.value : undefined,
                    targetCompanies: accountTargetCompaniesInput ? accountTargetCompaniesInput.value.trim() : undefined
                });
                if (res && res.ok) {
                    renderAccountStatus(res);
                    if (accountSaveStatus) {
                        accountSaveStatus.textContent = 'Saved & synced in real time';
                        accountSaveStatus.style.color = '#4ade80';
                    }
                } else if (accountSaveStatus) {
                    accountSaveStatus.textContent = (res && res.error) || 'Update failed';
                    accountSaveStatus.style.color = '#f87171';
                }
            } catch (err) {
                if (accountSaveStatus) {
                    accountSaveStatus.textContent = err.message || 'Update failed';
                    accountSaveStatus.style.color = '#f87171';
                }
            } finally {
                saveAccountDetailsBtn.disabled = false;
            }
        });
    }
    if (accountWebAppBtn && window.electronAPI && window.electronAPI.openWebApp) {
        accountWebAppBtn.addEventListener('click', async () => {
            accountWebAppBtn.disabled = true;
            try {
                await window.electronAPI.openWebApp();
            } finally {
                accountWebAppBtn.disabled = false;
            }
        });
    }
    if (window.electronAPI && window.electronAPI.onOpenSettingsAuth) {
        window.electronAPI.onOpenSettingsAuth(() => {
            if (accountAuthPanel) {
                accountAuthPanel.style.display = 'block';
                setSettingsAuthMode('login');
                verifySettingsSupabaseConnection();
                try {
                    accountAuthPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                } catch (_) {}
                if (settingsAuthEmailInput) setTimeout(() => settingsAuthEmailInput.focus(), 60);
            }
        });
    }
    if (accountSignOutBtn && window.electronAPI && window.electronAPI.authSignOut) {
        accountSignOutBtn.addEventListener('click', async () => {
            accountSignOutBtn.disabled = true;
            try {
                await window.electronAPI.authSignOut();
                renderAccountStatus({ authenticated: false, user: null });
                if (accountAuthPanel) {
                    accountAuthPanel.style.display = 'block';
                    setSettingsAuthMode('login');
                    setSettingsAuthStatus('', 'Signed out. Sign in again to reconnect.');
                }
            } finally {
                accountSignOutBtn.disabled = false;
            }
        });
    }

    // ESC key to close
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            window.api.send('close-settings');
        }
    });
}); 
