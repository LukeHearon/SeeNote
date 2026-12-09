import { getOverride } from './overrideStore';

export const launchScreen = {
  get appName() { return getOverride('ui.launchScreen.appName') ?? "SeeNote"; },
  get projectsHeading() { return getOverride('ui.launchScreen.projectsHeading') ?? "Recent"; },
  get searchPlaceholder() { return getOverride('ui.launchScreen.searchPlaceholder') ?? "Search…"; },
  get noSearchResults() { return getOverride('ui.launchScreen.noSearchResults') ?? "No matches."; },
  get projectBadge() { return getOverride('ui.launchScreen.projectBadge') ?? "Project"; },
  get fileBadge() { return getOverride('ui.launchScreen.fileBadge') ?? "File"; },
  get unlinkFileTitle() { return getOverride('ui.launchScreen.unlinkFileTitle') ?? "Remove from Recent?"; },
  get unlinkFileMessage() { return getOverride('ui.launchScreen.unlinkFileMessage') ?? "This removes the file from the list. The file itself is not deleted."; },
  get unlinkButton() { return getOverride('ui.launchScreen.unlinkButton') ?? "Remove"; },
  get setupSyncButton() { return getOverride('ui.launchScreen.setupSyncButton') ?? "Git Sync Help"; },
  get openExistingButton() { return getOverride('ui.launchScreen.openExistingButton') ?? "Open Project"; },
  get openFileButton() { return getOverride('ui.launchScreen.openFileButton') ?? "Open File"; },
  get newProjectButton() { return getOverride('ui.launchScreen.newProjectButton') ?? "New Project"; },
  get settingsButton() { return getOverride('ui.launchScreen.settingsButton') ?? "Settings"; },
  get loadError() { return getOverride('ui.launchScreen.loadError') ?? "Failed to load projects"; },
  get openError() { return getOverride('ui.launchScreen.openError') ?? "Could not open project"; },
  get loadingProjects() { return getOverride('ui.launchScreen.loadingProjects') ?? "Loading projects…"; },
  get noProjects() { return getOverride('ui.launchScreen.noProjects') ?? "No projects yet."; },
  get createFirstProject() { return getOverride('ui.launchScreen.createFirstProject') ?? "Create your first project"; },
  get projectNotFound() { return getOverride('ui.launchScreen.projectNotFound') ?? "(not found)"; },
  get projectSettingsUnreadable() { return getOverride('ui.launchScreen.projectSettingsUnreadable') ?? "(settings unreadable)"; },
  get showDataFolder() { return getOverride('ui.launchScreen.showDataFolder') ?? "App Data"; },
  get relinkTitle() { return getOverride('ui.launchScreen.relinkTitle') ?? "Re-link this project?"; },
  get relinkMessage() { return getOverride('ui.launchScreen.relinkMessage') ?? "Here's what's in the folder you selected:"; },
  get statusFound() { return getOverride('ui.launchScreen.statusFound') ?? "found"; },
  get statusMissing() { return getOverride('ui.launchScreen.statusMissing') ?? "missing"; },
  get nameConflictSelected() { return getOverride('ui.launchScreen.nameConflictSelected') ?? "selected"; },
  get nameConflictDiffers() { return getOverride('ui.launchScreen.nameConflictDiffers') ?? "differs"; },
  get locate() { return getOverride('ui.launchScreen.locate') ?? "Locate"; },
  get relinkButton() { return getOverride('ui.launchScreen.relinkButton') ?? "Re-link"; },
  get nameLabel() { return getOverride('ui.launchScreen.nameLabel') ?? "Name"; },
  get cancelButton() { return getOverride('ui.launchScreen.cancelButton') ?? "Cancel"; },
  get updateButton() { return getOverride('ui.launchScreen.updateButton') ?? "Update"; },
  get updatingButton() { return getOverride('ui.launchScreen.updatingButton') ?? "Updating…"; },
  get viewButton() { return getOverride('ui.launchScreen.viewButton') ?? "View"; },
  get viewChangesButton() { return getOverride('ui.launchScreen.viewChangesButton') ?? "View changes"; },
  get updateErrorPrefix() { return getOverride('ui.launchScreen.updateErrorPrefix') ?? "Update failed:"; },
  currentVersion: (version: string) => `v${version}`,
  lastOpened: (dateStr: string) => `Last opened ${dateStr}`,
  mediaPath: (path: string) => `Media: ${path}`,
  annotationsPath: (path: string) => `Annotations: ${path}`,
  showInFileManager: (label: string) => `Show project in ${label}`,
  updateAvailable: (bumpType: 'major' | 'minor' | 'patch', version: string) => `New ${bumpType} version available: v${version}`,
};

export const releaseNotesModal = {
  get loading() { return getOverride('ui.releaseNotesModal.loading') ?? "Loading release notes…"; },
  get loadError() { return getOverride('ui.releaseNotesModal.loadError') ?? "Couldn't load release notes from GitHub."; },
  get empty() { return getOverride('ui.releaseNotesModal.empty') ?? "No release notes for this version."; },
  title: (version: string) => `What's new in v${version}`,
};

export const createProjectModal = {
  get title() { return getOverride('ui.createProjectModal.title') ?? "Create New Project"; },
  get tabSettings() { return getOverride('ui.createProjectModal.tabSettings') ?? "Settings"; },
  get tabPreferences() { return getOverride('ui.createProjectModal.tabPreferences') ?? "Preferences"; },
  get projectDirLabel() { return getOverride('ui.createProjectModal.projectDirLabel') ?? "Project Directory"; },
  get projectDirPlaceholder() { return getOverride('ui.createProjectModal.projectDirPlaceholder') ?? "/path/to/project"; },
  get githubSyncLabel() { return getOverride('ui.createProjectModal.githubSyncLabel') ?? "GitHub Sync"; },
  get errorDirRequired() { return getOverride('ui.createProjectModal.errorDirRequired') ?? "Project directory is required."; },
  get errorNameRequired() { return getOverride('ui.createProjectModal.errorNameRequired') ?? "Project name is required."; },
  get errorMediaRequired() { return getOverride('ui.createProjectModal.errorMediaRequired') ?? "Media directory is required."; },
  get errorAnnotationsRequired() { return getOverride('ui.createProjectModal.errorAnnotationsRequired') ?? "Annotations directory is required."; },
  get errorDirNotExist() { return getOverride('ui.createProjectModal.errorDirNotExist') ?? "Project directory does not exist."; },
  errorAlreadyExists: (name: string) => `Project "${name}" already exists in this location.`,
  infoAlreadyExists: (name: string) => `Project "${name}" already exists in this location.`,
  get infoDirWillBeCreated() { return getOverride('ui.createProjectModal.infoDirWillBeCreated') ?? "Directory does not exist yet; it will be created when the project is created."; },
  get infoNoRepoConfigured() { return getOverride('ui.createProjectModal.infoNoRepoConfigured') ?? "No repository configured. Set a URL on the Settings tab to enable sync."; },
  get cancelButton() { return getOverride('ui.createProjectModal.cancelButton') ?? "Cancel"; },
  get createButton() { return getOverride('ui.createProjectModal.createButton') ?? "Create Project"; },
  get creatingButton() { return getOverride('ui.createProjectModal.creatingButton') ?? "Creating…"; },
  get openExistingButton() { return getOverride('ui.createProjectModal.openExistingButton') ?? "Open Existing Project"; },
};

export const projectSettingsModal = {
  get title() { return getOverride('ui.projectSettingsModal.title') ?? "Project Settings"; },
  get titleApplicationOnly() { return getOverride('ui.projectSettingsModal.titleApplicationOnly') ?? "Application Settings"; },
  get errorNameRequired() { return getOverride('ui.projectSettingsModal.errorNameRequired') ?? "Project name is required."; },
  get errorMediaRequired() { return getOverride('ui.projectSettingsModal.errorMediaRequired') ?? "Media directory is required."; },
  get errorAnnotationsRequired() { return getOverride('ui.projectSettingsModal.errorAnnotationsRequired') ?? "Annotations directory is required."; },
  get errorMediaMissing() { return getOverride('ui.projectSettingsModal.errorMediaMissing') ?? "Media directory does not exist."; },
  get mediaDirMissing() { return getOverride('ui.projectSettingsModal.mediaDirMissing') ?? "Directory does not exist."; },
  get annotationDirMissing() { return getOverride('ui.projectSettingsModal.annotationDirMissing') ?? "Directory does not exist yet; it will be created when the first annotation is saved."; },
  get tabApplication() { return getOverride('ui.projectSettingsModal.tabApplication') ?? "Application Settings"; },
  get tabSettings() { return getOverride('ui.projectSettingsModal.tabSettings') ?? "Project Settings"; },
  get tabPreferences() { return getOverride('ui.projectSettingsModal.tabPreferences') ?? "User Preferences"; },
  get tabSingleFile() { return getOverride('ui.projectSettingsModal.tabSingleFile') ?? "Single File"; },
  get tabBuzzdetect() { return getOverride('ui.projectSettingsModal.tabBuzzdetect') ?? "buzzdetect"; },
  get singleFileIntro() { return getOverride('ui.projectSettingsModal.singleFileIntro') ?? "How files opened on their own, outside any project, are read. Projects keep their own copies of these in Project Settings."; },
  get closeButton() { return getOverride('ui.projectSettingsModal.closeButton') ?? "Close"; },
  get ffmpegPathLabel() { return getOverride('ui.projectSettingsModal.ffmpegPathLabel') ?? "ffmpeg location"; },
  get ffmpegPathHint() { return getOverride('ui.projectSettingsModal.ffmpegPathHint') ?? "Used to open .wma files, which have no bundled decoder. Leave blank to search your PATH and the usual install locations automatically; an empty box means nothing was found."; },
  get ffmpegPathDetected() { return getOverride('ui.projectSettingsModal.ffmpegPathDetected') ?? "Detected automatically — edit to use a different install."; },
  get cancelButton() { return getOverride('ui.projectSettingsModal.cancelButton') ?? "Cancel"; },
  get saveButton() { return getOverride('ui.projectSettingsModal.saveButton') ?? "Save"; },
  get savingButton() { return getOverride('ui.projectSettingsModal.savingButton') ?? "Checking…"; },
  get moveAnnotationsTitle() { return getOverride('ui.projectSettingsModal.moveAnnotationsTitle') ?? "Move Annotations"; },
  get moveAnnotationsMessage() { return getOverride('ui.projectSettingsModal.moveAnnotationsMessage') ?? "The annotations directory has changed. Would you like to copy your existing annotation files to the new directory?"; },
  get handleConflictsTitle() { return getOverride('ui.projectSettingsModal.handleConflictsTitle') ?? "Handle Conflicts"; },
  get handleConflictsMessage() { return getOverride('ui.projectSettingsModal.handleConflictsMessage') ?? "If annotation files already exist in the new directory, how should conflicts be resolved?"; },
  get dontCopyButton() { return getOverride('ui.projectSettingsModal.dontCopyButton') ?? "Don't Copy"; },
  get copyAnnotationsButton() { return getOverride('ui.projectSettingsModal.copyAnnotationsButton') ?? "Copy Annotations"; },
  get skipExistingButton() { return getOverride('ui.projectSettingsModal.skipExistingButton') ?? "Skip Existing"; },
  get overwriteButton() { return getOverride('ui.projectSettingsModal.overwriteButton') ?? "Overwrite"; },
  get copyingButton() { return getOverride('ui.projectSettingsModal.copyingButton') ?? "Copying…"; },
  get projectDirLabel() { return getOverride('ui.projectSettingsModal.projectDirLabel') ?? "Project Directory"; },
  get showInFinderTitle() { return getOverride('ui.projectSettingsModal.showInFinderTitle') ?? "Show in Finder"; },
  // Auto-pull preference
  get autoPullLabel() { return getOverride('ui.projectSettingsModal.autoPullLabel') ?? "Automatically pull remote changes"; },
  get autoPullHint() { return getOverride('ui.projectSettingsModal.autoPullHint') ?? "Merge in teammates' annotation changes on project open and every couple of minutes, without pushing your own edits."; },
  // Datetime display format preference
  get dateTimeFormatHeader() { return getOverride('ui.projectSettingsModal.dateTimeFormatHeader') ?? "Datetime Format"; },
  get dateTimeFormatHint() { return getOverride('ui.projectSettingsModal.dateTimeFormatHint') ?? "How wall-clock datetimes (spectrogram ruler, running time, From/To fields) are displayed."; },
  get dateTimeFormatFriendlyLabel() { return getOverride('ui.projectSettingsModal.dateTimeFormatFriendlyLabel') ?? "Friendly"; },
  get dateTimeFormatIsoLabel() { return getOverride('ui.projectSettingsModal.dateTimeFormatIsoLabel') ?? "ISO 8601"; },
};

export const annotationToolEditModal = {
  get labelField() { return getOverride('ui.annotationToolEditModal.labelField') ?? "Label"; },
  get descriptionField() { return getOverride('ui.annotationToolEditModal.descriptionField') ?? "Description"; },
  get descriptionPlaceholder() { return getOverride('ui.annotationToolEditModal.descriptionPlaceholder') ?? "When to use this label…"; },
  get colorField() { return getOverride('ui.annotationToolEditModal.colorField') ?? "Color"; },
  get customColorTitle() { return getOverride('ui.annotationToolEditModal.customColorTitle') ?? "Custom color"; },
  get exampleClipsField() { return getOverride('ui.annotationToolEditModal.exampleClipsField') ?? "Example clips"; },
  get renameWarning() { return getOverride('ui.annotationToolEditModal.renameWarning') ?? "Will rename existing annotations across all tracks"; },
  reassociateWarning: (count: number) => `Will reassociate ${count} Custom annotation(s) to this tool`,
  get importButton() { return getOverride('ui.annotationToolEditModal.importButton') ?? "Import"; },
  get viewButton() { return getOverride('ui.annotationToolEditModal.viewButton') ?? "View"; },
  get duplicateLabelError() { return getOverride('ui.annotationToolEditModal.duplicateLabelError') ?? "A tool with this label already exists"; },
  similarLabelWarning: (others: string[]) => `A tool${others.length > 1 ? 's' : ''} with a similar name${others.length > 1 ? 's' : ''} already exists: ${others.join(', ')}`,
  get cancelButton() { return getOverride('ui.annotationToolEditModal.cancelButton') ?? "Cancel"; },
  get saveButton() { return getOverride('ui.annotationToolEditModal.saveButton') ?? "Save"; },
  get createButton() { return getOverride('ui.annotationToolEditModal.createButton') ?? "Create tool"; },
  get deleteButton() { return getOverride('ui.annotationToolEditModal.deleteButton') ?? "Delete tool"; },
};

export const annotationToolsSettingsModal = {
  get importing() { return getOverride('ui.annotationToolsSettingsModal.importing') ?? "Importing…"; },
  get importTools() { return getOverride('ui.annotationToolsSettingsModal.importTools') ?? "Import tools"; },
  get toolNamePlaceholder() { return getOverride('ui.annotationToolsSettingsModal.toolNamePlaceholder') ?? "Add tool"; },
  get hotkeysHeading() { return getOverride('ui.annotationToolsSettingsModal.hotkeysHeading') ?? "Hotkeys"; },
  get newTool() { return getOverride('ui.annotationToolsSettingsModal.newTool') ?? "New tool"; },
  get unassignedHeading() { return getOverride('ui.annotationToolsSettingsModal.unassignedHeading') ?? "Unassigned"; },
  get unassignAll() { return getOverride('ui.annotationToolsSettingsModal.unassignAll') ?? "Unassign All"; },
  get settingsTitle() { return getOverride('ui.annotationToolsSettingsModal.settingsTitle') ?? "Annotation Tool Settings"; },
};

export const deleteToolConfirmDialog = {
  title: (name: string) => `Delete "${name}"?`,
  get unlinkExplanation() { return getOverride('ui.deleteToolConfirmDialog.unlinkExplanation') ?? "Unlink — removes the tool and reassigns its annotations to Custom across all files."; },
  get deleteExplanation() { return getOverride('ui.deleteToolConfirmDialog.deleteExplanation') ?? "Delete — removes the tool and permanently deletes all its annotations across all files."; },
  get cancelButton() { return getOverride('ui.deleteToolConfirmDialog.cancelButton') ?? "Cancel"; },
  get unlinkButton() { return getOverride('ui.deleteToolConfirmDialog.unlinkButton') ?? "Unlink"; },
  get deleteButton() { return getOverride('ui.deleteToolConfirmDialog.deleteButton') ?? "Delete"; },
};

export const gitSyncSetupModal = {
  get title() { return getOverride('ui.gitSyncSetupModal.title') ?? "Set up a synced project"; },
  get gotItButton() { return getOverride('ui.gitSyncSetupModal.gotItButton') ?? "Got it"; },
  get introP() { return getOverride('ui.gitSyncSetupModal.introP') ?? "Set up git syncing to coordinate with collaborators and have a handy git history of your annotations. Only annotations are synced; media files, annotation tools, and settings are local."; },
  get step1_title() { return getOverride('ui.gitSyncSetupModal.step1_title') ?? "Create a GitHub account"; },
  get step1_p1() { return getOverride('ui.gitSyncSetupModal.step1_p1') ?? "Skip this if you already have one. Otherwise go to `github.com` and sign up — a free account is enough."; },
  get step2_title() { return getOverride('ui.gitSyncSetupModal.step2_title') ?? "Create a repository"; },
  get step2_p1() { return getOverride('ui.gitSyncSetupModal.step2_p1') ?? "On GitHub, click **New** (or **New repository**). Give it a name, optionally set it to **Private** for sensitive data, and click **Create repository**."; },
  get step3_title() { return getOverride('ui.gitSyncSetupModal.step3_title') ?? "Generate an access token"; },
  get step3_intro() { return getOverride('ui.gitSyncSetupModal.step3_intro') ?? "On GitHub, go to:"; },
  get step3_path() { return getOverride('ui.gitSyncSetupModal.step3_path') ?? "`Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token`"; },
  get step3_li1() { return getOverride('ui.gitSyncSetupModal.step3_li1') ?? "Give the token a name and an expiration you're comfortable with."; },
  get step3_li2() { return getOverride('ui.gitSyncSetupModal.step3_li2') ?? "Under **Repository access**, choose **Only select repositories** and pick the repo you made in step 2."; },
  get step3_li3() { return getOverride('ui.gitSyncSetupModal.step3_li3') ?? "In the Permissions section, click the **Add Permissions** button, check the **Contents** box, and make sure the Access is set to **Read and write**."; },
  get step3_li4() { return getOverride('ui.gitSyncSetupModal.step3_li4') ?? "Click **Generate token**; copy it and save it somewhere secure. GitHub only shows it once."; },
  get step4_title() { return getOverride('ui.gitSyncSetupModal.step4_title') ?? "Enter the details in SeeNote"; },
  get step4_intro() { return getOverride('ui.gitSyncSetupModal.step4_intro') ?? "Create or open your project, then open Project Settings (gear icon by the project name) → Preferences. Enter the following information:"; },
  get step4_li1() { return getOverride('ui.gitSyncSetupModal.step4_li1') ?? "the access token"; },
  get step4_li2() { return getOverride('ui.gitSyncSetupModal.step4_li2') ?? "the token storage method; it’s strongly advised to use the OS keychain to securely store the token. If you store in plaintext, anyone with access to the preferences.json file (stored in .seenote/ within the project dir) can gain permissions to your repository."; },
  get step4_li3() { return getOverride('ui.gitSyncSetupModal.step4_li3') ?? "**your name** — recorded as the author of your edits so collaborators can see who changed what."; },
  get step4_save() { return getOverride('ui.gitSyncSetupModal.step4_save') ?? "Click **Save**."; },
  get step5_title() { return getOverride('ui.gitSyncSetupModal.step5_title') ?? "Sync"; },
  get step5_p1() { return getOverride('ui.gitSyncSetupModal.step5_p1') ?? "A **refresh icon** now appears in the project toolbar. Click it to push your annotations and pull in everyone else's. Sync whenever you want to share your work or catch up on theirs."; },
  get step5_p2() { return getOverride('ui.gitSyncSetupModal.step5_p2') ?? "Annotations merge automatically: if two people label the same recording, both sets are kept — only a deliberate deletion removes a label. A short summary shows what changed after each sync."; },
  get step6_title() { return getOverride('ui.gitSyncSetupModal.step6_title') ?? "Add collaborators"; },
  get step6_p1() { return getOverride('ui.gitSyncSetupModal.step6_p1') ?? "In your repository on GitHub, go to `Settings → Collaborators → Add people` and invite each collaborator by their GitHub username. Once they accept, each person repeats steps 3–5 on their own machine — their own token, their own name, the same repository URL. Everyone's edits merge together."; },
  get securityNote() { return getOverride('ui.gitSyncSetupModal.securityNote') ?? "Your token is stored only on this computer and is never uploaded to the repository — by default in your OS keychain. If an unsigned build keeps prompting for a password, switch **Token storage** to **plaintext** in Project Settings (saved unencrypted on disk, still never pushed). Keep the token private — anyone who has it can write to your annotations. If it ever leaks, delete it on GitHub and generate a new one."; },
};

export const gitSyncUserFields = {
  get tokenLabel() { return getOverride('ui.gitSyncUserFields.tokenLabel') ?? "GitHub access token"; },
  get tokenPlaceholder() { return getOverride('ui.gitSyncUserFields.tokenPlaceholder') ?? "fine-grained PAT (github_pat_…)"; },
  get tokenStorageLabel() { return getOverride('ui.gitSyncUserFields.tokenStorageLabel') ?? "Token storage"; },
  get keychainOption() { return getOverride('ui.gitSyncUserFields.keychainOption') ?? "OS keychain"; },
  get plaintextOption() { return getOverride('ui.gitSyncUserFields.plaintextOption') ?? "Plaintext"; },
  get storedUnencryptedHint() { return getOverride('ui.gitSyncUserFields.storedUnencryptedHint') ?? "Stored in plain text"; },
  get storedUnencryptedDetail() { return getOverride('ui.gitSyncUserFields.storedUnencryptedDetail') ?? "in .seenote/preferences.json within the project directory. It is never pushed to the repo, but anything that can read your files can read the token. This is convenient, but it is not secure. Use a narrowly-scoped PAT and guard it well."; },
  get keychainNoteWindows() { return getOverride('ui.gitSyncUserFields.keychainNoteWindows') ?? "Saved in Windows Credential Manager, never in preferences.json."; },
  get keychainNoteMac() { return getOverride('ui.gitSyncUserFields.keychainNoteMac') ?? "Saved in your macOS Keychain, never in preferences.json. Unsigned builds may prompt for your password when the token is read."; },
  get keychainNoteLinux() { return getOverride('ui.gitSyncUserFields.keychainNoteLinux') ?? "Saved in your system keyring (Secret Service), never in preferences.json. The keyring may prompt to unlock."; },
  get patFormatWarning() { return getOverride('ui.gitSyncUserFields.patFormatWarning') ?? "Token doesn't look like a GitHub fine-grained PAT (expected prefix: github_pat_)"; },
  get nameLabel() { return getOverride('ui.gitSyncUserFields.nameLabel') ?? "Annotator name"; },
  get nameHint() { return getOverride('ui.gitSyncUserFields.nameHint') ?? "Recorded as the author of your changes in every synced project."; },
};

export const projectBaseFields = {
  get syncSettingsHeading() { return getOverride('ui.projectBaseFields.syncSettingsHeading') ?? "Sync Settings"; },
  get examplePrefix() { return getOverride('ui.projectBaseFields.examplePrefix') ?? "E.g."; },
  get previewDateLabel() { return getOverride('ui.projectBaseFields.previewDateLabel') ?? "July 31, 2026 4:56 PM"; },
  get projectNameLabel() { return getOverride('ui.projectBaseFields.projectNameLabel') ?? "Project Name"; },
  get mediaLabel() { return getOverride('ui.projectBaseFields.mediaLabel') ?? "Media"; },
  get annotationsLabel() { return getOverride('ui.projectBaseFields.annotationsLabel') ?? "Annotations"; },
  get decimalPlacesLabel() { return getOverride('ui.projectBaseFields.decimalPlacesLabel') ?? "Output Decimal Places"; },
  get decimalPlacesHelp() { return getOverride('ui.projectBaseFields.decimalPlacesHelp') ?? "for timestamps"; },
  get filenameTimeLabel() { return getOverride('ui.projectBaseFields.filenameTimeLabel') ?? "Filename Timestamp"; },
  get filenameTimeHelp() { return getOverride('ui.projectBaseFields.filenameTimeHelp') ?? "YYYY/YY year, MM month, DD day, HH hour, mm minute, ss second. Everything else is literal. Lets SeeNote show times as real dates."; },
  get filenameTimePlaceholder() { return getOverride('ui.projectBaseFields.filenameTimePlaceholder') ?? "(optional) e.g. YYMMDD_HHMM"; },
  get filenameTimeIncomplete() { return getOverride('ui.projectBaseFields.filenameTimeIncomplete') ?? "Needs a year, a month, and a day to identify a date."; },
  get filenameTimeOffsetLabel() { return getOverride('ui.projectBaseFields.filenameTimeOffsetLabel') ?? "Offset Separator"; },
  get filenameTimeOffsetHelp() { return getOverride('ui.projectBaseFields.filenameTimeOffsetHelp') ?? "If set, the digits between this text and the extension are added as seconds (e.g. \"_s\" reads 52860 from \"..._s52860.mp3\")."; },
  get filenameTimeOffsetPlaceholder() { return getOverride('ui.projectBaseFields.filenameTimeOffsetPlaceholder') ?? "(optional) e.g. _s"; },
  get buzzdetectLabel() { return getOverride('ui.projectBaseFields.buzzdetectLabel') ?? "Results"; },
  get buzzdetectPlaceholder() { return getOverride('ui.projectBaseFields.buzzdetectPlaceholder') ?? "(optional) directory of {ident}_buzzdetect.csv"; },
  get buzzdetectSectionLabel() { return getOverride('ui.projectBaseFields.buzzdetectSectionLabel') ?? "buzzdetect"; },
  get buzzdetectTrimPrefixLabel() { return getOverride('ui.projectBaseFields.buzzdetectTrimPrefixLabel') ?? "Trim \"activation_\" from column names"; },
  get buzzdetectTrimPrefixHint() { return getOverride('ui.projectBaseFields.buzzdetectTrimPrefixHint') ?? "Off if a CSV column genuinely starts with \"activation_\" and that should stay in its neuron label."; },
  get syncLabel() { return getOverride('ui.projectBaseFields.syncLabel') ?? "Sync"; },
  get repoUrlLabel() { return getOverride('ui.projectBaseFields.repoUrlLabel') ?? "Repository URL"; },
  get repoUrlPlaceholder() { return getOverride('ui.projectBaseFields.repoUrlPlaceholder') ?? "https://github.com/your-lab/annotations.git"; },
  get addTokenLabel() { return getOverride('ui.projectBaseFields.addTokenLabel') ?? "Add access token"; },
  get advancedSection() { return getOverride('ui.projectBaseFields.advancedSection') ?? "Advanced"; },
};

export const buzzdetectSettings = {
  get analysisHeading() { return getOverride('ui.buzzdetectSettings.analysisHeading') ?? "Analysis settings"; },
  get analysisIntro() { return getOverride('ui.buzzdetectSettings.analysisIntro') ?? "How SeeNote runs buzzdetect on the track you're viewing, using the buzzdetect app set in Application Settings."; },
  get appLabel() { return getOverride('ui.buzzdetectSettings.appLabel') ?? "buzzdetect app"; },
  get appPlaceholder() { return getOverride('ui.buzzdetectSettings.appPlaceholder') ?? "path to buzzdetect.app, its install folder, or a clone of the repository"; },
  get appAutoDetected() { return getOverride('ui.buzzdetectSettings.appAutoDetected') ?? "found automatically"; },
  get appHint() { return getOverride('ui.buzzdetectSettings.appHint') ?? "Used to analyze tracks, in every project and in single-file mode."; },
  get appInApplicationSettings() { return getOverride('ui.buzzdetectSettings.appInApplicationSettings') ?? "Set the buzzdetect app in Application Settings."; },
  get appChecking() { return getOverride('ui.buzzdetectSettings.appChecking') ?? "Checking…"; },
  get browse() { return getOverride('ui.buzzdetectSettings.browse') ?? "Browse"; },
  get modelLabel() { return getOverride('ui.buzzdetectSettings.modelLabel') ?? "Model"; },
  get modelChoose() { return getOverride('ui.buzzdetectSettings.modelChoose') ?? "Choose a model…"; },
  get modelMissing() { return getOverride('ui.buzzdetectSettings.modelMissing') ?? "(not installed)"; },
  get classesLabel() { return getOverride('ui.buzzdetectSettings.classesLabel') ?? "Classes out"; },
  get classesAll() { return getOverride('ui.buzzdetectSettings.classesAll') ?? "All"; },
  get gainLabel() { return getOverride('ui.buzzdetectSettings.gainLabel') ?? "Gain"; },
  get gainHelp() { return getOverride('ui.buzzdetectSettings.gainHelp') ?? "multiplies the audio before analysis; 1 leaves it unchanged"; },
  get fullQualityLabel() { return getOverride('ui.buzzdetectSettings.fullQualityLabel') ?? "Full quality decoding"; },
  get fullQualityHint() { return getOverride('ui.buzzdetectSettings.fullQualityHint') ?? "Resample at soxr's HQ setting instead of the faster default. Results differ slightly."; },
  get gpuLabel() { return getOverride('ui.buzzdetectSettings.gpuLabel') ?? "Use GPU"; },
  get gpuHint() { return getOverride('ui.buzzdetectSettings.gpuHint') ?? "Analyze on the graphics processor (CoreML on a Mac, CUDA on NVIDIA cards) instead of the CPU. Usually faster."; },
  get gpuUnavailable() { return getOverride('ui.buzzdetectSettings.gpuUnavailable') ?? "This buzzdetect install has no GPU support."; },
  get fp16Label() { return getOverride('ui.buzzdetectSettings.fp16Label') ?? "Reduced precision (fp16)"; },
  get fp16Hint() { return getOverride('ui.buzzdetectSettings.fp16Hint') ?? "On the GPU, run the model in 16-bit numbers: roughly twice as fast again, with activations shifted by about 0.02. A results folder holds one precision or the other, never both."; },
  get fp16Unavailable() { return getOverride('ui.buzzdetectSettings.fp16Unavailable') ?? "This model has no reduced-precision graph."; },
  get lowPriorityLabel() { return getOverride('ui.buzzdetectSettings.lowPriorityLabel') ?? "Low priority"; },
  get lowPriorityHint() { return getOverride('ui.buzzdetectSettings.lowPriorityHint') ?? "Run the analysis at a lower CPU priority, so SeeNote and other programs stay responsive. Slower when the computer is busy."; },
  get locked() { return getOverride('ui.buzzdetectSettings.locked') ?? "Locked to match the results already in the buzzdetect directory. buzzdetect won't add results with different settings to a folder."; },
  get noDirectory() { return getOverride('ui.buzzdetectSettings.noDirectory') ?? "Set a Results Directory above to analyze tracks from SeeNote."; },
  get saveResultsLabel() { return getOverride('ui.buzzdetectSettings.saveResultsLabel') ?? "Save results beside the file"; },
  get saveResultsHint() { return getOverride('ui.buzzdetectSettings.saveResultsHint') ?? "Write {name}_buzzdetect.csv next to the audio file, where SeeNote finds it next time; buzzdetect also leaves a log there. Off: results go to a temporary folder."; },
  get autoAnalyzeLabel() { return getOverride('ui.buzzdetectSettings.autoAnalyzeLabel') ?? "Auto-analyze"; },
  get autoAnalyzeHint() { return getOverride('ui.buzzdetectSettings.autoAnalyzeHint') ?? "Analyze each track as it opens, if it has no finished results yet. Your own preference; not shared with collaborators."; },
};

export const directoryField = {
  get portabilityWarning() { return getOverride('ui.directoryField.portabilityWarning') ?? "This path is outside the project directory; SeeNote can read the files, but the project will not be portable to other machines."; },
  get nearbyNote() { return getOverride('ui.directoryField.nearbyNote') ?? "Outside the project directory, so it's saved relative to the project (../). Move this folder and the project together."; },
};

export const openProjectModal = {
  get title() { return getOverride('ui.openProjectModal.title') ?? "Open Project From Archive"; },
  get archiveLabel() { return getOverride('ui.openProjectModal.archiveLabel') ?? "Archive"; },
  get archivePlaceholder() { return getOverride('ui.openProjectModal.archivePlaceholder') ?? "Choose a .zip, .tar, or .tar.gz file"; },
  get destinationLabel() { return getOverride('ui.openProjectModal.destinationLabel') ?? "Extract To"; },
  get destinationPlaceholder() { return getOverride('ui.openProjectModal.destinationPlaceholder') ?? "Choose a destination folder"; },
  get folderNameLabel() { return getOverride('ui.openProjectModal.folderNameLabel') ?? "Project Folder Name"; },
  get folderNamePlaceholder() { return getOverride('ui.openProjectModal.folderNamePlaceholder') ?? "Project folder name"; },
  projectLocation: (path: string) => `Project location: ${path}`,
  destinationExists: (path: string) => `"${path}" already exists. Choose a different destination.`,
  get cancelButton() { return getOverride('ui.openProjectModal.cancelButton') ?? "Cancel"; },
  get extractButton() { return getOverride('ui.openProjectModal.extractButton') ?? "Extract & Open"; },
  get extractingButton() { return getOverride('ui.openProjectModal.extractingButton') ?? "Extracting…"; },
};

export const openProjectMenu = {
  get fromFolder() { return getOverride('ui.openProjectMenu.fromFolder') ?? "From Folder"; },
  get fromArchive() { return getOverride('ui.openProjectMenu.fromArchive') ?? "From Archive"; },
};

export const repairProjectModal = {
  get title() { return getOverride('ui.repairProjectModal.title') ?? "Media directory not found"; },
  message: (projectName: string) => `The media directory for ${projectName} no longer exists. Please choose a new path.`,
  get mediaDirLabel() { return getOverride('ui.repairProjectModal.mediaDirLabel') ?? "Media Directory (missing)"; },
  get cancelButton() { return getOverride('ui.repairProjectModal.cancelButton') ?? "Cancel"; },
  get saveButton() { return getOverride('ui.repairProjectModal.saveButton') ?? "Save & Open"; },
};

export const annotationToolsPanel = {
  get refresh() { return getOverride('ui.annotationToolsPanel.refresh') ?? "Refresh annotations"; },
  get header() { return getOverride('ui.annotationToolsPanel.header') ?? "Labels"; },
  get loading() { return getOverride('ui.annotationToolsPanel.loading') ?? "Loading labels"; },
  get selectLabel() { return getOverride('ui.annotationToolsPanel.selectLabel') ?? "Select"; },
  get customLabel() { return getOverride('ui.annotationToolsPanel.customLabel') ?? "Custom"; },
  get showExamples() { return getOverride('ui.annotationToolsPanel.showExamples') ?? "Show examples"; },
  get contextEdit() { return getOverride('ui.annotationToolsPanel.contextEdit') ?? "Edit"; },
  get contextDelete() { return getOverride('ui.annotationToolsPanel.contextDelete') ?? "Delete"; },
};

export const sidebarSection = {
  get collapseSection() { return getOverride('ui.sidebarSection.collapseSection') ?? "Collapse"; },
  get expandSection() { return getOverride('ui.sidebarSection.expandSection') ?? "Expand"; },
};

export const neuronPalette = {
  get refresh() { return getOverride('ui.neuronPalette.refresh') ?? "Refresh buzzdetect results"; },
  get header() { return getOverride('ui.neuronPalette.header') ?? "buzzdetect"; },
  get selectAll() { return getOverride('ui.neuronPalette.selectAll') ?? "All"; },
  get selectNone() { return getOverride('ui.neuronPalette.selectNone') ?? "None"; },
  get noData() { return getOverride('ui.neuronPalette.noData') ?? "No buzzdetect activations for this track"; },
  get customColorTitle() { return getOverride('ui.neuronPalette.customColorTitle') ?? "Custom color"; },
  // Right-click menu.
  get menuPin() { return getOverride('ui.neuronPalette.menuPin') ?? "Pin"; },
  get menuUnpin() { return getOverride('ui.neuronPalette.menuUnpin') ?? "Unpin"; },
  get menuIsolate() { return getOverride('ui.neuronPalette.menuIsolate') ?? "Isolate"; },
  get menuUnisolate() { return getOverride('ui.neuronPalette.menuUnisolate') ?? "Stop isolating"; },
  get menuColor() { return getOverride('ui.neuronPalette.menuColor') ?? "Color…"; },
  get menuPlot() { return getOverride('ui.neuronPalette.menuPlot') ?? "Plot"; },
  get menuUnplot() { return getOverride('ui.neuronPalette.menuUnplot') ?? "Stop plotting"; },
  // Graph-wide settings block.
  get settingsTitle() { return getOverride('ui.neuronPalette.settingsTitle') ?? "Graph settings"; },
  get seriesHeader() { return getOverride('ui.neuronPalette.seriesHeader') ?? "Series"; },
  get seriesActivation() { return getOverride('ui.neuronPalette.seriesActivation') ?? "Activation"; },
  get seriesDetectionRate() { return getOverride('ui.neuronPalette.seriesDetectionRate') ?? "Detection rate"; },
  get binWidthHeader() { return getOverride('ui.neuronPalette.binWidthHeader') ?? "Bin width (s)"; },
  get yAxisHeader() { return getOverride('ui.neuronPalette.yAxisHeader') ?? "Y-axis range"; },
  get yAxisRescale() { return getOverride('ui.neuronPalette.yAxisRescale') ?? "Rescale each neuron to its peak"; },
  get subsetHeader() { return getOverride('ui.neuronPalette.subsetHeader') ?? "Subset to detections"; },
  get subsetMinRateLabel() { return getOverride('ui.neuronPalette.subsetMinRateLabel') ?? "Min detection rate"; },
  get subsetNoNeurons() { return getOverride('ui.neuronPalette.subsetNoNeurons') ?? "Type a Subset at value on a neuron above to subset by it."; },
  get subsetBufferLabel() { return getOverride('ui.neuronPalette.subsetBufferLabel') ?? "Buffer (s)"; },
  get subsetPinBinWidth() { return getOverride('ui.neuronPalette.subsetPinBinWidth') ?? "Measured over the bin width above."; },
  // What the cut came to. `of` separates kept audio from the file's length.
  get statsKeptLabel() { return getOverride('ui.neuronPalette.statsKeptLabel') ?? "Kept"; },
  statsKept: (kept: string, source: string, percent: string) => `${kept} of ${source} (${percent})`,
  statsBreakdown: (regions: number, frames: number) =>
    `${regions.toLocaleString('en-US')} region${regions === 1 ? '' : 's'} · ${frames.toLocaleString('en-US')} frame${frames === 1 ? '' : 's'}`,
  // Per-neuron threshold fields on a row.
  get settingsThreshold() { return getOverride('ui.neuronPalette.settingsThreshold') ?? "Detection at"; },
  get settingsSubsetThreshold() { return getOverride('ui.neuronPalette.settingsSubsetThreshold') ?? "Subset at"; },
  // Placeholder in an empty "Detection at" box: this neuron never detects.
  get settingsThresholdOff() { return getOverride('ui.neuronPalette.settingsThresholdOff') ?? "none"; },
  // Placeholder in an empty "Subset at" box: this neuron isn't cutting at all.
  get settingsSubsetOff() { return getOverride('ui.neuronPalette.settingsSubsetOff') ?? "off"; },
  // Its counterpart where the pick is a switch rather than a number (detection-rate mode).
  get settingsSubsetOn() { return getOverride('ui.neuronPalette.settingsSubsetOn') ?? "on"; },
};

export const findLabelPanel = {
  searchFailed: (err: string) => `Search failed: ${err}`,
  renameFailed: (err: string) => `Rename failed: ${err}`,
  get title() { return getOverride('ui.findLabelPanel.title') ?? "Find & Rename"; },
  get labelPlaceholder() { return getOverride('ui.findLabelPanel.labelPlaceholder') ?? "Search labels…"; },
  // Short pill captions for the three matching toggles; the spelled-out names
  // below are their tooltips.
  get caseToggleCaption() { return getOverride('ui.findLabelPanel.caseToggleCaption') ?? "Aa"; },
  get partialToggleCaption() { return getOverride('ui.findLabelPanel.partialToggleCaption') ?? "*a*"; },
  get regexToggleCaption() { return getOverride('ui.findLabelPanel.regexToggleCaption') ?? ".*"; },
  get partialCheckboxLabel() { return getOverride('ui.findLabelPanel.partialCheckboxLabel') ?? "Partial match"; },
  get caseCheckboxLabel() { return getOverride('ui.findLabelPanel.caseCheckboxLabel') ?? "Case sensitive"; },
  get regexCheckboxLabel() { return getOverride('ui.findLabelPanel.regexCheckboxLabel') ?? "Regular expression"; },
  get invalidRegexError() { return getOverride('ui.findLabelPanel.invalidRegexError') ?? "Invalid regular expression."; },
  get scanningLabel() { return getOverride('ui.findLabelPanel.scanningLabel') ?? "Searching…"; },
  get noMatchesLabel() { return getOverride('ui.findLabelPanel.noMatchesLabel') ?? "No matching annotations found."; },
  get emptyQueryHint() { return getOverride('ui.findLabelPanel.emptyQueryHint') ?? "Type a label to search."; },
  get closeTooltip() { return getOverride('ui.findLabelPanel.closeTooltip') ?? "Close the find panel"; },
  get prevMatchTooltip() { return getOverride('ui.findLabelPanel.prevMatchTooltip') ?? "Previous match (Shift+Enter)"; },
  get nextMatchTooltip() { return getOverride('ui.findLabelPanel.nextMatchTooltip') ?? "Next match (Enter)"; },
  get matchRowTooltip() { return getOverride('ui.findLabelPanel.matchRowTooltip') ?? "Go to this annotation"; },
  get renameHeading() { return getOverride('ui.findLabelPanel.renameHeading') ?? "Rename matches"; },
  get newLabelPlaceholder() { return getOverride('ui.findLabelPanel.newLabelPlaceholder') ?? "New label…"; },
  get renameSelectedButton() { return getOverride('ui.findLabelPanel.renameSelectedButton') ?? "Rename Selected"; },
  get scopeCurrentTrackLabel() { return getOverride('ui.findLabelPanel.scopeCurrentTrackLabel') ?? "Track"; },
  get scopeWholeProjectLabel() { return getOverride('ui.findLabelPanel.scopeWholeProjectLabel') ?? "Project"; },
  get scopeCurrentTrackTooltip() { return getOverride('ui.findLabelPanel.scopeCurrentTrackTooltip') ?? "Search only the open track"; },
  get scopeFolderLabel() { return getOverride('ui.findLabelPanel.scopeFolderLabel') ?? "Folder"; },
  scopeFolderTooltip: (folderName: string) => `Search every track under ${folderName}`,
  get scopeFolderDisabledTooltip() { return getOverride('ui.findLabelPanel.scopeFolderDisabledTooltip') ?? "Enter a folder in the file panel to narrow the search to it"; },
  get scopeWholeProjectTooltip() { return getOverride('ui.findLabelPanel.scopeWholeProjectTooltip') ?? "Search every track in the project"; },
  matchPositionLabel: (position: number, count: number) => `${position} / ${count}`,
  get renameButton() { return getOverride('ui.findLabelPanel.renameButton') ?? "Rename All"; },
  get renamingButton() { return getOverride('ui.findLabelPanel.renamingButton') ?? "Renaming…"; },
};

export const annotationToolLibrary = {
  get exampleClipsSubtitle() { return getOverride('ui.annotationToolLibrary.exampleClipsSubtitle') ?? "— example clips"; },
  get noExampleClips() { return getOverride('ui.annotationToolLibrary.noExampleClips') ?? "No example clips."; },
  get frequencyLabel() { return getOverride('ui.annotationToolLibrary.frequencyLabel') ?? "Frequency (Hz)"; },
  showIn: (fileManager: string) => `Show in ${fileManager}`,
};

export const annotationOverlay = {
  get namePlaceholder() { return getOverride('ui.annotationOverlay.namePlaceholder') ?? "Name..."; },
  get contextBindHotkey() { return getOverride('ui.annotationOverlay.contextBindHotkey') ?? "Bind to hotkey"; },
  get contextCopyAnnotation() { return getOverride('ui.annotationOverlay.contextCopyAnnotation') ?? "Copy annotation"; },
  get contextListenExample() { return getOverride('ui.annotationOverlay.contextListenExample') ?? "Listen to example"; },
};

export const spectrogramView = {
  get generating() { return getOverride('ui.spectrogramView.generating') ?? "Generating spectrogram…"; },
  get exportSelectionLabel() { return getOverride('ui.spectrogramView.exportSelectionLabel') ?? "Export selected audio…"; },
};

export const videoPane = {
  get videoDisabled() { return getOverride('ui.videoPane.videoDisabled') ?? "Video Disabled"; },
  get warnFast() { return getOverride('ui.videoPane.warnFast') ?? "Fast mode: video plays independently — the playhead is approximate and audio filters are disabled."; },
  get warnMixedNoSelection() { return getOverride('ui.videoPane.warnMixedNoSelection') ?? "Mixed mode: audio filters only apply inside a selection. Outside a selection the video plays independently."; },
  get warnMixedUnsupported() { return getOverride('ui.videoPane.warnMixedUnsupported') ?? "Mixed mode: this file's format doesn't support frame-accurate playback, so the picture may not stay perfectly in sync even inside a selection."; },
  get warnAccurateUnsupported() { return getOverride('ui.videoPane.warnAccurateUnsupported') ?? "This file's format doesn't support frame-accurate playback. The picture may not stay perfectly in sync with the audio."; },
  get switchModesHint() { return getOverride('ui.videoPane.switchModesHint') ?? "Switch modes with the picker in the bottom-left"; },
  get loadingFile() { return getOverride('ui.videoPane.loadingFile') ?? "Loading file..."; },
  get modeLabel() { return getOverride('ui.videoPane.modeLabel') ?? "MODE"; },
  get processingMedia() { return getOverride('ui.videoPane.processingMedia') ?? "Processing Media..."; },
  get videoModeLabel() { return getOverride('ui.videoPane.videoModeLabel') ?? "Video Mode"; },
  get codecErrorTitle() { return getOverride('ui.videoPane.codecErrorTitle') ?? "Can't display this video"; },
  get codecErrorDecode() { return getOverride('ui.videoPane.codecErrorDecode') ?? "Your system is missing a codec for this video."; },
  get codecErrorDecodeHintLinux() { return getOverride('ui.videoPane.codecErrorDecodeHintLinux') ?? "Linux: likely a missing GStreamer plugin (varies by codec — commonly gstreamer1.0-libav or gstreamer1.0-plugins-bad)."; },
  get videoElementErrorLinux() { return getOverride('ui.videoPane.videoElementErrorLinux') ?? "Fast mode's video preview isn't available for this file on Linux. Switch to Accurate mode to view it."; },
  get videoElementError() { return getOverride('ui.videoPane.videoElementError') ?? "This video couldn't be loaded for playback."; },
  get codecErrorRead() { return getOverride('ui.videoPane.codecErrorRead') ?? "Couldn't read this file. If it's on a removable drive, check that it's still connected."; },
};

export const videoPlayer = {
  get audioTrackActive() { return getOverride('ui.videoPlayer.audioTrackActive') ?? "Audio Track Active"; },
  get noMediaLoaded() { return getOverride('ui.videoPlayer.noMediaLoaded') ?? "No Media Loaded"; },
};

export const buzzdetectPanel = {
  get noActivations() { return getOverride('ui.buzzdetectPanel.noActivations') ?? "No buzzdetect activations for this track"; },
  get subsetEmpty() { return getOverride('ui.buzzdetectPanel.subsetEmpty') ?? "No frames meet the subset criteria"; },
  get subsetEmptyTitle() { return getOverride('ui.buzzdetectPanel.subsetEmptyTitle') ?? "No audio meets the subset criteria"; },
  get subsetEmptyHint() { return getOverride('ui.buzzdetectPanel.subsetEmptyHint') ?? "Lower a Subset at value or the min detection rate to keep more of this track."; },
  get subsetTurnOff() { return getOverride('ui.buzzdetectPanel.subsetTurnOff') ?? "Turn off subset"; },
  get detection() { return getOverride('ui.buzzdetectPanel.detection') ?? "Detection"; },
  get noDetection() { return getOverride('ui.buzzdetectPanel.noDetection') ?? "No Detection"; },
  get rescaledMax() { return getOverride('ui.buzzdetectPanel.rescaledMax') ?? "Max"; },
  get timeReadoutHeader() { return getOverride('ui.buzzdetectPanel.timeReadoutHeader') ?? "Time"; },
  get rawActivationsHeader() { return getOverride('ui.buzzdetectPanel.rawActivationsHeader') ?? "Activations"; },
  get avgActivationsHeader() { return getOverride('ui.buzzdetectPanel.avgActivationsHeader') ?? "Mean Activations"; },
  get noValue() { return getOverride('ui.buzzdetectPanel.noValue') ?? "–"; },
  get analyzeButton() { return getOverride('ui.buzzdetectPanel.analyzeButton') ?? "Analyze this file"; },
  get analyzeTooltip() { return getOverride('ui.buzzdetectPanel.analyzeTooltip') ?? "Run buzzdetect on this track with the project's analysis settings"; },
  get analyzing() { return getOverride('ui.buzzdetectPanel.analyzing') ?? "Analyzing"; },
  get stopAnalysisTooltip() { return getOverride('ui.buzzdetectPanel.stopAnalysisTooltip') ?? "Stop. What's done so far is kept, and the next run picks up from there."; },
  get rateTooltip() { return getOverride('ui.buzzdetectPanel.rateTooltip') ?? "Analysis speed: seconds of audio analyzed per second, over the last 5 seconds"; },
  get needsSettingsBefore() { return getOverride('ui.buzzdetectPanel.needsSettingsBefore') ?? "To analyze this file, first choose your "; },
  get needsSettingsLink() { return getOverride('ui.buzzdetectPanel.needsSettingsLink') ?? "analysis settings"; },
  get needsSettingsAfter() { return getOverride('ui.buzzdetectPanel.needsSettingsAfter') ?? "."; },
  get partialResults() { return getOverride('ui.buzzdetectPanel.partialResults') ?? "Analysis not finished"; },
  get finishAnalysisButton() { return getOverride('ui.buzzdetectPanel.finishAnalysisButton') ?? "Finish analyzing"; },
};

export const debugConsole = {
  get title() { return getOverride('ui.debugConsole.title') ?? "Debug Console"; },
  get noLogs() { return getOverride('ui.debugConsole.noLogs') ?? "No logs yet..."; },
};

export const fileTree = {
  get unsupported() { return getOverride('ui.fileTree.unsupported') ?? "(unsupported)"; },
  get emptyHint() { return getOverride('ui.fileTree.emptyHint') ?? "Open a file or folder to browse"; },
  get copyIdent() { return getOverride('ui.fileTree.copyIdent') ?? "Copy ident"; },
  get importAnnotations() { return getOverride('ui.fileTree.importAnnotations') ?? "Import annotations…"; },
  get scanning() { return getOverride('ui.fileTree.scanning') ?? "Scanning media directory…"; },
  get noMediaFiles() { return getOverride('ui.fileTree.noMediaFiles') ?? "No compatible files found in your media directory"; },
  showingCount(shown: number, total: number) { return getOverride('ui.fileTree.showingCount') ?? `Showing ${shown} of ${total} files`; },
  get noFilesMatchFilter() { return getOverride('ui.fileTree.noFilesMatchFilter') ?? "No files match your active filters:"; },
  get filterTurnOff() { return getOverride('ui.fileTree.filterTurnOff') ?? "(turn off)"; },
  get annotatedFilterLabel() { return getOverride('ui.fileTree.annotatedFilterLabel') ?? "annotated"; },
  get unannotatedFilterLabel() { return getOverride('ui.fileTree.unannotatedFilterLabel') ?? "unannotated"; },
  get buzzdetectHasFilterLabel() { return getOverride('ui.fileTree.buzzdetectHasFilterLabel') ?? "has buzzdetect results"; },
  get buzzdetectNoneFilterLabel() { return getOverride('ui.fileTree.buzzdetectNoneFilterLabel') ?? "no buzzdetect results"; },
  get shuffleFolder() { return getOverride('ui.fileTree.shuffleFolder') ?? "Shuffle this folder"; },
  get reshuffle() { return getOverride('ui.fileTree.reshuffle') ?? "Reshuffle this folder"; },
  get stopShuffle() { return getOverride('ui.fileTree.stopShuffle') ?? "Stop shuffling"; },
  get refreshFileTree() { return getOverride('ui.fileTree.refreshFileTree') ?? "Refresh file list"; },
  get noFolder() { return getOverride('ui.fileTree.noFolder') ?? "No folder"; },
  get haveAnnotations() { return getOverride('ui.fileTree.haveAnnotations') ?? "have annotations"; },
  get haveBuzzdetect() { return getOverride('ui.fileTree.haveBuzzdetect') ?? "have buzzdetect results"; },
  countTooltip(n: number, total: number | string, noun: string) { return getOverride('ui.fileTree.countTooltip') ?? `${n} of ${total} tracks ${noun}`; },
  trackTooltip(noun: string) { return getOverride('ui.fileTree.trackTooltip') ?? `Track ${noun}`; },
  totalTracksTooltip(total: number) { return getOverride('ui.fileTree.totalTracksTooltip') ?? `${total} tracks`; },
  enterFolder(name: string) { return getOverride('ui.fileTree.enterFolder') ?? `Enter ${name}`; },
  unsupportedFileTooltip(name: string) { return getOverride('ui.fileTree.unsupportedFileTooltip') ?? `${name} (unsupported file type)`; },
  unsupportedCount(n: number) { return getOverride('ui.fileTree.unsupportedCount') ?? `${n} unsupported`; },
  notShown(n: number) { return getOverride('ui.fileTree.notShown') ?? `⋯ ${n} file${n !== 1 ? 's' : ''} not shown`; },
  showMediaIn(manager: string) { return getOverride('ui.fileTree.showMediaIn') ?? `Show media in ${manager}`; },
  showAnnotationsIn(manager: string) { return getOverride('ui.fileTree.showAnnotationsIn') ?? `Show Annotations in ${manager}`; },
};

export const frequencyAxisInputs = {
  get resetMax() { return getOverride('ui.frequencyAxisInputs.resetMax') ?? "Reset to the Nyquist limit"; },
  get resetMin() { return getOverride('ui.frequencyAxisInputs.resetMin') ?? "Reset to 0 Hz"; },
  get maxTitle() { return getOverride('ui.frequencyAxisInputs.maxTitle') ?? "Highest frequency to plot — accepts 8000 or 8k"; },
  get minTitle() { return getOverride('ui.frequencyAxisInputs.minTitle') ?? "Lowest frequency to plot — accepts 500 or 0.5k"; },
};

export const keyboardShortcutsView = {
  get scPlayPause() { return getOverride('ui.keyboardShortcutsView.scPlayPause') ?? "Play / Pause"; },
  get scToggleSpeed1Last() { return getOverride('ui.keyboardShortcutsView.scToggleSpeed1Last') ?? "Toggle speed (1× ↔ last)"; },
  get scMuteUnmute() { return getOverride('ui.keyboardShortcutsView.scMuteUnmute') ?? "Mute / Unmute"; },
  get scMovePlayheadBackwardAcceleratingPixel() { return getOverride('ui.keyboardShortcutsView.scMovePlayheadBackwardAcceleratingPixel') ?? "Move playhead backward (accelerating pixel nudge)"; },
  get scMovePlayheadForwardAcceleratingPixel() { return getOverride('ui.keyboardShortcutsView.scMovePlayheadForwardAcceleratingPixel') ?? "Move playhead forward (accelerating pixel nudge)"; },
  get scNudgeVideoForwardOneFrame() { return getOverride('ui.keyboardShortcutsView.scNudgeVideoForwardOneFrame') ?? "Nudge video forward one frame"; },
  get scNudgeVideoBackwardOneFrame() { return getOverride('ui.keyboardShortcutsView.scNudgeVideoBackwardOneFrame') ?? "Nudge video backward one frame"; },
  get scToggleLockPlayheadToCenter() { return getOverride('ui.keyboardShortcutsView.scToggleLockPlayheadToCenter') ?? "Toggle lock playhead to center"; },
  get scJumpToStartOfTrack() { return getOverride('ui.keyboardShortcutsView.scJumpToStartOfTrack') ?? "Jump to start of track"; },
  get scJumpToEndOfTrack() { return getOverride('ui.keyboardShortcutsView.scJumpToEndOfTrack') ?? "Jump to end of track"; },
  get scExtendSelectionBackward() { return getOverride('ui.keyboardShortcutsView.scExtendSelectionBackward') ?? "Extend selection backward"; },
  get scExtendSelectionForward() { return getOverride('ui.keyboardShortcutsView.scExtendSelectionForward') ?? "Extend selection forward"; },
  get scSweepASelectionWhilePlaying() { return getOverride('ui.keyboardShortcutsView.scSweepASelectionWhilePlaying') ?? "Sweep a selection while playing"; },
  get scSelectBackToStartOf() { return getOverride('ui.keyboardShortcutsView.scSelectBackToStartOf') ?? "Select back to start of track"; },
  get scSelectOnToEndOf() { return getOverride('ui.keyboardShortcutsView.scSelectOnToEndOf') ?? "Select on to end of track"; },
  get scJumpToPreviousAnnotationOr() { return getOverride('ui.keyboardShortcutsView.scJumpToPreviousAnnotationOr') ?? "Jump to previous annotation or subset segment"; },
  get scJumpToNextAnnotationOr() { return getOverride('ui.keyboardShortcutsView.scJumpToNextAnnotationOr') ?? "Jump to next annotation or subset segment"; },
  get scPreviousFindMatchWhileThe() { return getOverride('ui.keyboardShortcutsView.scPreviousFindMatchWhileThe') ?? "Previous find match (while the find panel is open)"; },
  get scNextFindMatchWhileThe() { return getOverride('ui.keyboardShortcutsView.scNextFindMatchWhileThe') ?? "Next find match (while the find panel is open)"; },
  get scPreviousTrack() { return getOverride('ui.keyboardShortcutsView.scPreviousTrack') ?? "Previous track"; },
  get scNextTrack() { return getOverride('ui.keyboardShortcutsView.scNextTrack') ?? "Next track"; },
  get scReadyAnnotationTool() { return getOverride('ui.keyboardShortcutsView.scReadyAnnotationTool') ?? "Ready annotation tool"; },
  get scSelectionModeUnreadyTools() { return getOverride('ui.keyboardShortcutsView.scSelectionModeUnreadyTools') ?? "Selection mode (unready tools)"; },
  get scToggleBuzzdetectResults() { return getOverride('ui.keyboardShortcutsView.scToggleBuzzdetectResults') ?? "Toggle buzzdetect results"; },
  get scSubsetTrackToBuzzdetectDetections() { return getOverride('ui.keyboardShortcutsView.scSubsetTrackToBuzzdetectDetections') ?? "Subset track to buzzdetect detections"; },
  get scPlayStopExampleClipFor() { return getOverride('ui.keyboardShortcutsView.scPlayStopExampleClipFor') ?? "Play / stop example clip for active tool"; },
  get scReadyAudioFilterTool() { return getOverride('ui.keyboardShortcutsView.scReadyAudioFilterTool') ?? "Ready audio filter tool"; },
  get scToggleAudioFiltering() { return getOverride('ui.keyboardShortcutsView.scToggleAudioFiltering') ?? "Toggle audio filtering"; },
  get scReadyVideoZoomTool() { return getOverride('ui.keyboardShortcutsView.scReadyVideoZoomTool') ?? "Ready video zoom tool"; },
  get scToggleVideoZoom() { return getOverride('ui.keyboardShortcutsView.scToggleVideoZoom') ?? "Toggle video zoom"; },
  get scZoomVideoIn() { return getOverride('ui.keyboardShortcutsView.scZoomVideoIn') ?? "Zoom video in"; },
  get scZoomVideoOut() { return getOverride('ui.keyboardShortcutsView.scZoomVideoOut') ?? "Zoom video out"; },
  get scUndoActivatedToolSelection() { return getOverride('ui.keyboardShortcutsView.scUndoActivatedToolSelection') ?? "Undo activated tool/selection"; },
  get scHideAnnotationLabels() { return getOverride('ui.keyboardShortcutsView.scHideAnnotationLabels') ?? "Hide annotation labels"; },
  get scSelectWholeTrack() { return getOverride('ui.keyboardShortcutsView.scSelectWholeTrack') ?? "Select whole track"; },
  get scExportSelectedAudio() { return getOverride('ui.keyboardShortcutsView.scExportSelectedAudio') ?? "Export selected audio"; },
  get scFindRenameLabelsRightHand() { return getOverride('ui.keyboardShortcutsView.scFindRenameLabelsRightHand') ?? "Find & rename labels (right-hand panel)"; },
  get scRemoveSelectedAnnotation() { return getOverride('ui.keyboardShortcutsView.scRemoveSelectedAnnotation') ?? "Remove selected annotation"; },
  get scDeselectAnnotationClearItsSelection() { return getOverride('ui.keyboardShortcutsView.scDeselectAnnotationClearItsSelection') ?? "Deselect annotation, clear its selection region"; },
  get scCopySelectedAnnotation() { return getOverride('ui.keyboardShortcutsView.scCopySelectedAnnotation') ?? "Copy selected annotation"; },
  get scSplitAnnotationAtPlayhead() { return getOverride('ui.keyboardShortcutsView.scSplitAnnotationAtPlayhead') ?? "Split selected annotation at playhead"; },
  get scToggleKnife() { return getOverride('ui.keyboardShortcutsView.scToggleKnife') ?? "Knife: click an annotation to split it there (toggle)"; },
  get scPasteAnnotationAtPlayhead() { return getOverride('ui.keyboardShortcutsView.scPasteAnnotationAtPlayhead') ?? "Paste annotation at playhead"; },
  get scBindSelectedAnnotationToA() { return getOverride('ui.keyboardShortcutsView.scBindSelectedAnnotationToA') ?? "Bind selected annotation to a hotkey and ready its tool (or ready its tool if already bound)"; },
  get scUnassignAllAnnotationToolHotkeys() { return getOverride('ui.keyboardShortcutsView.scUnassignAllAnnotationToolHotkeys') ?? "Unassign all annotation tool hotkeys"; },
  get scUndo() { return getOverride('ui.keyboardShortcutsView.scUndo') ?? "Undo"; },
  get scRedo() { return getOverride('ui.keyboardShortcutsView.scRedo') ?? "Redo"; },
  get scRedo2() { return getOverride('ui.keyboardShortcutsView.scRedo2') ?? "Redo"; },
  get scOpenTheHelpGuide() { return getOverride('ui.keyboardShortcutsView.scOpenTheHelpGuide') ?? "Open the help guide"; },
  get scQuickTooltipsOnHover() { return getOverride('ui.keyboardShortcutsView.scQuickTooltipsOnHover') ?? "Quick tooltips on hover"; },
  get groupPlayback() { return getOverride('ui.keyboardShortcutsView.groupPlayback') ?? "Playback"; },
  get groupNavigation() { return getOverride('ui.keyboardShortcutsView.groupNavigation') ?? "Navigation"; },
  get groupTools() { return getOverride('ui.keyboardShortcutsView.groupTools') ?? "Tools"; },
  get groupAnnotations() { return getOverride('ui.keyboardShortcutsView.groupAnnotations') ?? "Annotations"; },
  get groupApp() { return getOverride('ui.keyboardShortcutsView.groupApp') ?? "App"; },
  get noShortcuts() { return getOverride('ui.keyboardShortcutsView.noShortcuts') ?? "No shortcuts for this key"; },
};

export const projectOpening = {
  get opening() { return getOverride('ui.projectOpening.opening') ?? "Opening project…"; },
};

export const annotationWindow = {
  get buzzdetectOpenTrack() { return getOverride('ui.annotationWindow.buzzdetectOpenTrack') ?? "Open a track to analyze it."; },
  get buzzdetectNoResultsDir() { return getOverride('ui.annotationWindow.buzzdetectNoResultsDir') ?? "Set a Results Directory under Project Settings → buzzdetect."; },
  // Sync menu
  get commitLabel() { return getOverride('ui.annotationWindow.commitLabel') ?? "Commit message"; },
  get commitPlaceholder() { return getOverride('ui.annotationWindow.commitPlaceholder') ?? "Update annotations"; },
  get syncMenuCancel() { return getOverride('ui.annotationWindow.syncMenuCancel') ?? "Cancel"; },
  get syncMenuConfirm() { return getOverride('ui.annotationWindow.syncMenuConfirm') ?? "Sync"; },
  get viewGithubRepo() { return getOverride('ui.annotationWindow.viewGithubRepo') ?? "View GitHub repo"; },
  // Sync result toast
  get syncFailedAuth() { return getOverride('ui.annotationWindow.syncFailedAuth') ?? "Access token rejected"; },
  get syncFailed() { return getOverride('ui.annotationWindow.syncFailed') ?? "Sync failed"; },
  get syncComplete() { return getOverride('ui.annotationWindow.syncComplete') ?? "Sync complete"; },
  get autoPullComplete() { return getOverride('ui.annotationWindow.autoPullComplete') ?? "Annotations updated"; },
  get autoPullBlocked() { return getOverride('ui.annotationWindow.autoPullBlocked') ?? "Remote changes need a manual sync"; },
  get remoteClearsApplied() { return getOverride('ui.annotationWindow.remoteClearsApplied') ?? "A teammate cleared these tracks:"; },
  get remoteDeletionsKept() { return getOverride('ui.annotationWindow.remoteDeletionsKept') ?? "Kept files the remote had lost (they will be restored on the next sync):"; },
  // Shown when a sync finds annotation files that are now empty while history
  // still holds records for them. Emptying a track deletes those records for
  // every collaborator, so it is never committed without this confirmation.
  get pendingClearsPrompt() { return getOverride('ui.annotationWindow.pendingClearsPrompt') ?? "The following tracks now have no annotations:"; },
  get pendingClearsQuestion() { return getOverride('ui.annotationWindow.pendingClearsQuestion') ?? "Commit these changes?"; },
  get pendingClearsCommit() { return getOverride('ui.annotationWindow.pendingClearsCommit') ?? "Commit"; },
  get pendingClearsKeep() { return getOverride('ui.annotationWindow.pendingClearsKeep') ?? "Not now"; },
  // Sync toast tallies: "<verb> +N, −M annotations across K recordings."
  get syncUploaded() { return getOverride('ui.annotationWindow.syncUploaded') ?? "Uploaded"; },
  get syncDownloaded() { return getOverride('ui.annotationWindow.syncDownloaded') ?? "Downloaded"; },
  syncTallySuffix: (pluralAnnotations: boolean, recordings: number) =>
    ` annotation${pluralAnnotations ? 's' : ''} across ${recordings} recording${recordings === 1 ? '' : 's'}.`,
  // Import-conflict dialog
  get importConflictTitle() { return getOverride('ui.annotationWindow.importConflictTitle') ?? "Annotations already exist"; },
  get importErrorTitle() { return getOverride('ui.annotationWindow.importErrorTitle') ?? "Could not import annotations"; },
  get importCancel() { return getOverride('ui.annotationWindow.importCancel') ?? "Cancel"; },
  get importOverwrite() { return getOverride('ui.annotationWindow.importOverwrite') ?? "Overwrite"; },
  get importMerge() { return getOverride('ui.annotationWindow.importMerge') ?? "Merge"; },
  importConflictMessage: (existing: number, incoming: number, source: string) =>
    `This track already has ${existing} annotation${existing !== 1 ? 's' : ''}. Importing ${incoming} from ${source} — overwrite the existing ones, or merge (append) the new ones onto them?`,
  get importOk() { return getOverride('ui.annotationWindow.importOk') ?? "OK"; },
  // Spectrogram settings panel
  get freqHeader() { return getOverride('ui.annotationWindow.freqHeader') ?? "Frequency (Hz)"; },
  get freqMin() { return getOverride('ui.annotationWindow.freqMin') ?? "Min"; },
  get freqMax() { return getOverride('ui.annotationWindow.freqMax') ?? "Max"; },
  get fftHeader() { return getOverride('ui.annotationWindow.fftHeader') ?? "FFT"; },
  get windowSize() { return getOverride('ui.annotationWindow.windowSize') ?? "Window Size"; },
  get scaleLabel() { return getOverride('ui.annotationWindow.scaleLabel') ?? "Scale"; },
  get scaleLinear() { return getOverride('ui.annotationWindow.scaleLinear') ?? "Linear"; },
  get scaleLog() { return getOverride('ui.annotationWindow.scaleLog') ?? "Logarithmic"; },
  get scaleMel() { return getOverride('ui.annotationWindow.scaleMel') ?? "Mel"; },
  // Overlays
  get videoLabel() { return getOverride('ui.annotationWindow.videoLabel') ?? "Video"; },
  get exampleAudioPlaying() { return getOverride('ui.annotationWindow.exampleAudioPlaying') ?? "Example audio is playing"; },
  get noMediaTitle() { return getOverride('ui.annotationWindow.noMediaTitle') ?? "No Media Loaded"; },
  get noMediaHint() { return getOverride('ui.annotationWindow.noMediaHint') ?? "Open a video or audio file to begin annotating"; },
};

export const popouts = {
  get videoTitle() { return getOverride('ui.popouts.videoTitle') ?? "Video"; },
  get spectrogramTitle() { return getOverride('ui.popouts.spectrogramTitle') ?? "Spectrogram"; },
  get buzzdetectTitle() { return getOverride('ui.popouts.buzzdetectTitle') ?? "Buzzdetect results"; },
  get barLabel() { return getOverride('ui.popouts.barLabel') ?? "Popped out"; },
  get allPoppedOut() { return getOverride('ui.popouts.allPoppedOut') ?? "Everything is popped out"; },
};

export const singleFileWindow = {
  get buzzdetectPreparing() { return getOverride('ui.singleFileWindow.buzzdetectPreparing') ?? "Preparing…"; },
  get buzzdetectChoiceTitle() { return getOverride('ui.singleFileWindow.buzzdetectChoiceTitle') ?? "buzzdetect results"; },
  get buzzdetectChoiceMessage() { return getOverride('ui.singleFileWindow.buzzdetectChoiceMessage') ?? "Open a results CSV you already have, or analyze this file now with the buzzdetect app."; },
  get buzzdetectChoiceRunning() { return getOverride('ui.singleFileWindow.buzzdetectChoiceRunning') ?? "This file is being analyzed. Its progress is in the buzzdetect panel."; },
  get buzzdetectChoiceNoApp() { return getOverride('ui.singleFileWindow.buzzdetectChoiceNoApp') ?? "Open a results CSV you already have. To analyze files from SeeNote, set the buzzdetect app in Application Settings."; },
  get buzzdetectChoiceCancel() { return getOverride('ui.singleFileWindow.buzzdetectChoiceCancel') ?? "Cancel"; },
  get buzzdetectChoiceNeedsSettings() { return getOverride('ui.singleFileWindow.buzzdetectChoiceNeedsSettings') ?? "To analyze this file, first choose your analysis settings."; },
  get buzzdetectChoiceSettings() { return getOverride('ui.singleFileWindow.buzzdetectChoiceSettings') ?? "Settings…"; },
  get replaceResultsTitle() { return getOverride('ui.singleFileWindow.replaceResultsTitle') ?? "Replace the existing results?"; },
  replaceResultsMessage: (kind: 'complete' | 'partial') => getOverride('ui.singleFileWindow.replaceResultsMessage')
    ?? (kind === 'complete'
      ? "This file already has finished results. Analyzing again deletes them and writes new results."
      : "This file has unfinished results for different neurons, which a new analysis can't continue. Analyzing deletes them and starts over."),
  get replaceResultsConfirm() { return getOverride('ui.singleFileWindow.replaceResultsConfirm') ?? "Delete and analyze"; },
  get buzzdetectChoiceOpen() { return getOverride('ui.singleFileWindow.buzzdetectChoiceOpen') ?? "Open existing results…"; },
  get buzzdetectChoiceAnalyze() { return getOverride('ui.singleFileWindow.buzzdetectChoiceAnalyze') ?? "Analyze"; },
  get importBuzzdetectLabel() { return getOverride('ui.singleFileWindow.importBuzzdetectLabel') ?? "buzzdetect"; },
  get importBuzzdetectFilter() { return getOverride('ui.singleFileWindow.importBuzzdetectFilter') ?? "buzzdetect results"; },
  get importBuzzdetectErrorTitle() { return getOverride('ui.singleFileWindow.importBuzzdetectErrorTitle') ?? "Could not import buzzdetect results"; },
  get importBuzzdetectErrorOk() { return getOverride('ui.singleFileWindow.importBuzzdetectErrorOk') ?? "OK"; },
};

export const timeReadout = {
  get unitSeconds() { return getOverride('ui.timeReadout.unitSeconds') ?? "Seconds"; },
  get unitHms() { return getOverride('ui.timeReadout.unitHms') ?? "HMS"; },
  get unitDate() { return getOverride('ui.timeReadout.unitDate') ?? "Date"; },
};

export const applicationSettingsFields = {
  get browse() { return getOverride('ui.applicationSettingsFields.browse') ?? "Browse"; },
};

export const helpWindow = {
  get close() { return getOverride('ui.helpWindow.close') ?? "Close"; },
};
