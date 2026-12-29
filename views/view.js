export class View {
    constructor() {
        this.elements = {
            form: document.getElementById('question-form'),
            questionInput: document.getElementById('question'),
            language: document.getElementById('input-language'),
            status: document.getElementById('api-status'),
            diagnosticButton: document.getElementById('diagnostic-button'),
            diagnostics: document.getElementById('diagnostic-output'),
            output: document.getElementById('output'),
            button: document.getElementById('ask-button'),
            year: document.getElementById('year'),
            fileInput: document.getElementById('file-input'),
            filePreview: document.getElementById('file-preview'),
            fileUploadBtn: document.getElementById('file-upload-btn'),
            fileSelectedName: document.getElementById('file-selected-name')
        };
        this.previewUrl = null;
    }

    setYear() {
        this.elements.year.textContent = new Date().getFullYear();
    }

    onDiagnosticsClick(callback) {
        this.elements.diagnosticButton.addEventListener('click', callback);
    }

    setDiagnostics(message) {
        this.elements.diagnostics.hidden = false;
        this.elements.diagnostics.textContent = message;
    }

    setStatus(message) {
        this.elements.status.textContent = message;
    }

    setReady(ready) {
        this.elements.button.disabled = !ready;
    }

    getQuestionText() {
        return this.elements.questionInput.value;
    }

    getInputLanguage() {
        return this.elements.language.value;
    }

    getFile() {
        return this.elements.fileInput.files[0] || null;
    }

    setOutput(text) {
        this.elements.output.textContent = text;
    }

    setButtonToStopMode() {
        this.elements.button.textContent = 'Parar';
        this.elements.button.classList.add('stop-button');
    }

    setButtonToSendMode() {
        this.elements.button.textContent = 'Enviar';
        this.elements.button.classList.remove('stop-button');
    }

    clearFilePreview() {
        if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
        this.previewUrl = null;
        this.elements.filePreview.replaceChildren();
        this.elements.fileSelectedName.textContent = '';
    }

    handleFilePreview(event) {
        this.clearFilePreview();
        const file = event.target.files[0];
        if (!file) return;

        this.elements.fileSelectedName.textContent = file.name;
        const fileInfo = document.createElement('div');
        fileInfo.className = 'file-info';
        this.previewUrl = URL.createObjectURL(file);

        if (file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = this.previewUrl;
            img.alt = 'Prévia do arquivo enviado';
            img.className = 'preview-image';
            fileInfo.appendChild(img);
        } else if (file.type.startsWith('audio/')) {
            const audio = document.createElement('audio');
            audio.src = this.previewUrl;
            audio.controls = true;
            audio.className = 'preview-audio';
            fileInfo.appendChild(audio);
        }

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'remove-file-btn';
        removeBtn.textContent = 'Remover arquivo';
        removeBtn.addEventListener('click', () => {
            this.elements.fileInput.value = '';
            this.clearFilePreview();
        });
        fileInfo.appendChild(removeBtn);
        this.elements.filePreview.appendChild(fileInfo);
    }

    triggerFileInput() {
        this.elements.fileInput.click();
    }

    onFileChange(callback) {
        this.elements.fileInput.addEventListener('change', callback);
    }

    onFileButtonClick(callback) {
        this.elements.fileUploadBtn.addEventListener('click', callback);
    }

    onFormSubmit(callback) {
        this.elements.form.addEventListener('submit', callback);
    }
}
