async function uploadFileForWeb (file) {
    if (typeof window !== 'undefined' && window.publiiUploader) {
        return window.publiiUploader.upload(file);
    }
    return { path: await mainProcessAPI.getPathForFile(file) };
}
const extensions = {
    theme: {
        completed: 'uploadedTheme',
        error: 'theme.uploadThemeErrorMessage'
    },
    plugin: {
        completed: 'uploadedPlugin',
        error: 'plugins.uploadPluginErrorMessage'
    },
    language: {
        completed: 'uploadedLanguage',
        error: 'langs.uploadLanguageErrorMessage'
    }
};

function pickFileFromInput () {
    // Desktop renderer and vm-based specs have no browser uploader: keep the
    // native dialog contract there. The web shim always installs one.
    if (typeof window === 'undefined' || !window.publiiUploader) {
        return mainProcessAPI.invoke(
            'app-main-process-select-files', 'extension-install', [], { returnResult: true, multiple: false }
        ).then(result => (!result || result.canceled || !result.filePaths || !result.filePaths.length)
            ? []
            : result.filePaths.map(filePath => ({ path: filePath })));
    }

    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.style.display = 'none';
        document.body.appendChild(input);

        let finished = false;
        const finish = files => {
            if (finished) return;
            finished = true;
            input.removeEventListener('cancel', onCancel);
            window.removeEventListener('focus', onFocus);
            input.remove();
            resolve(files);
        };
        const onCancel = () => finish([]);
        const onFocus = () => {
            // `cancel` is authoritative where supported; focus is a fallback
            // for browsers that do not fire it.
            setTimeout(() => {
                if (!finished && !input.files.length) finish([]);
            }, 1000);
        };

        input.addEventListener('change', () => finish(Array.from(input.files)));
        input.addEventListener('cancel', onCancel);
        window.addEventListener('focus', onFocus);
        input.click();
    });
}

export default {
    data () {
        return {
            installingExtension: false,
            installationLoading: false,
            installationPickerOpen: false,
            installationTimer: null,
            installationSequence: 0,
            installationDisposed: false
        };
    },
    methods: {
        async pickExtensionFile (kind) {
            if (this.installingExtension || this.installationPickerOpen) {
                return;
            }

            this.installationPickerOpen = true;

            try {
                const files = await pickFileFromInput();
                const file = files[0];

                if (!this.installationDisposed && file) {
                    await this.installExtension(kind, async () => {
                        const uploaded = await uploadFileForWeb(file);
                        return uploaded.path;
                    });
                }
            } catch (error) {
                if (!this.installationDisposed) {
                    this.showExtensionInstallError(kind);
                }
            } finally {
                this.installationPickerOpen = false;
            }
        },
        installDroppedExtension (kind, file) {
            if (!file || this.installationPickerOpen) {
                return;
            }

            return this.installExtension(kind, async () => {
                const uploaded = await uploadFileForWeb(file);
                return mainProcessAPI.normalizePath(uploaded.path);
            });
        },
        async installExtension (kind, resolvePath) {
            if (this.installingExtension || this.installationDisposed) {
                return;
            }

            const sequence = ++this.installationSequence;
            this.installingExtension = true;
            this.installationLoading = false;
            this.installationTimer = setTimeout(() => {
                this.installationLoading = true;
            }, 200);

            try {
                const sourcePath = await resolvePath();

                if (this.installationDisposed || sequence !== this.installationSequence) {
                    return;
                }

                if (!sourcePath) {
                    throw new Error('Missing extension source path');
                }

                mainProcessAPI.receiveOnce('app-' + kind + '-uploaded', data => {
                    if (this.installationDisposed || sequence !== this.installationSequence) {
                        return;
                    }

                    this.finishExtensionInstallation();
                    this[extensions[kind].completed](data);
                });
                mainProcessAPI.send('app-' + kind + '-upload', { sourcePath });
            } catch (error) {
                if (!this.installationDisposed && sequence === this.installationSequence) {
                    this.finishExtensionInstallation();
                    this.showExtensionInstallError(kind);
                }
            }
        },
        finishExtensionInstallation () {
            clearTimeout(this.installationTimer);
            this.installationTimer = null;
            this.installationLoading = false;
            this.installingExtension = false;
            this.installationSequence++;
        },
        showExtensionInstallError (kind) {
            this.$bus.$emit('message-display', {
                message: this.$t(extensions[kind].error),
                type: 'warning',
                lifeTime: 3
            });
        }
    },
    beforeDestroy () {
        this.installationDisposed = true;
        this.finishExtensionInstallation();
    }
};
