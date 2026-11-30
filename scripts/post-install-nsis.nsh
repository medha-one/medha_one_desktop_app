; Medha-one sets up its Whisper venv and .env inside %APPDATA% on first launch,
; so the installer does not bootstrap them into the install directory.

!macro customInstall
  ; Clear stale icon cache so Windows Explorer & Installed Apps display the updated Medha-one logo
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
