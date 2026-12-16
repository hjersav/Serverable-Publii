async function uploadFileForWeb (file) {
    if (typeof window !== 'undefined' && window.publiiUploader) {
        return window.publiiUploader.upload(file);
    }
    return { path: await mainProcessAPI.getPathForFile(file) };
}
/**
 * Shared theme upload flow: picks a theme ZIP file, adds it to the theme
 * library and refreshes the themes in the store.
 *
 * A component can override `themeUploadedHint(data)` to append a sentence to
 * the success toast, e.g. what to do with the new library version next;
 * `data.directory` names the uploaded theme.
 */

function pickFileFromInput () {
    if (typeof window === 'undefined' || !window.publiiUploader) {
        return mainProcessAPI.invoke('app-main-process-select-file', 'file-select')
            .then(() => new Promise(resolve => {
                mainProcessAPI.receiveOnce('app-file-selected', data => {
                    const paths = data && data.path && data.path.filePaths ? data.path.filePaths : [];
                    resolve(paths.map(filePath => ({ path: filePath })));
                });
            }));
    }

    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.zip';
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
    methods: {
        themeUploadedHint () {
            return '';
        },
        async installThemeFromFile () {
            const files = await pickFileFromInput();

            if (!files.length) {
                return;
            }

            const uploaded = await uploadFileForWeb(files[0]);

            mainProcessAPI.send('app-theme-upload', {
                sourcePath: uploaded.path
            });

            mainProcessAPI.receiveOnce('app-theme-uploaded', this.uploadedTheme);
        },
        uploadedTheme (data) {
            this.$store.commit('replaceAppThemes', data.themes);
            this.$store.commit('updateSiteThemes');

            let messageConfig = {
                message: '',
                type: 'success',
                lifeTime: 3
            };

            if (data.status === 'added') {
                messageConfig.message = this.$t('theme.addThemeSuccessMessage');
            } else if (data.status === 'updated') {
                messageConfig.message = this.$t('theme.updateThemeSuccessMessage');
            } else if (data.status === 'wrong-format') {
                messageConfig.message = this.$t('theme.uploadThemeErrorMessage');
                messageConfig.type = 'warning';
            }

            if (messageConfig.type === 'success') {
                let hint = this.themeUploadedHint(data);

                if (hint) {
                    messageConfig.message += ' ' + hint;
                    messageConfig.lifeTime = 6;
                }
            }

            this.$bus.$emit('app-update-notifications-counters');
            this.$bus.$emit('message-display', messageConfig);
        }
    }
};
