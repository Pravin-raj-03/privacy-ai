/**
 * Privacy-AI v2 Main Application
 * Smart privacy-preserving image processing with single API call
 * All image processing happens client-side - images never leave the browser
 */

class PrivacyAIApp {
    constructor() {
        // DOM Elements
        this.dropZone = document.getElementById('drop-zone');
        this.fileInput = document.getElementById('file-input');
        this.previewSection = document.getElementById('preview-section');
        this.originalPreview = document.getElementById('original-preview');
        this.protectedPreview = document.getElementById('protected-preview');
        this.processBtn = document.getElementById('process-btn');
        this.promptInput = document.getElementById('prompt-input');
        this.adapterSelect = document.getElementById('adapter-select');
        this.resultsSection = document.getElementById('results-section');
        this.resultImage = document.getElementById('result-image');
        this.statusText = document.getElementById('status-text');
        this.progressBar = document.getElementById('progress-bar');
        this.statsPanel = document.getElementById('stats-panel');

        // New UI elements for v2
        this.encryptionModeSelect = document.getElementById('encryption-mode');
        this.processModeSelect = document.getElementById('process-mode');

        // Pieplone UI elements
        this.pieploneStrategySelect = document.getElementById('pieplone-strategy');
        this.pipelineIndicator = document.getElementById('pipeline-indicator');

        // Processing components
        this.faceDetector = new FaceDetector();
        this.splitter = new SmartSplitter();
        this.pieplone = new PieplonePipeline();

        // Use pieplone mode by default
        this.usePieplone = true;

        // State
        this.currentImage = null;
        this.detectedFaces = [];
        this.protectedData = null;
        this.isProcessing = false;

        // Debug: Log found elements
        console.log('[Debug] DOM Elements:', {
            dropZone: !!this.dropZone,
            fileInput: !!this.fileInput,
            previewSection: !!this.previewSection,
            pieploneStrategy: !!this.pieploneStrategySelect
        });

        this.init();
    }

    async init() {
        try {
            // Initialize face detector
            this.updateStatus('Loading face detection model...');
            await this.faceDetector.load();
            this.updateStatus('Ready! Upload an image to begin.');
        } catch (error) {
            console.error('Face detector init error:', error);
            this.updateStatus('Face detector failed, but you can still upload images.');
        }

        // Set up event listeners
        this.setupEventListeners();

        // Load available adapters
        await this.loadAdapters();
    }

    setupEventListeners() {
        // Drag and drop
        if (this.dropZone) {
            this.dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                this.dropZone.classList.add('drag-over');
            });

            this.dropZone.addEventListener('dragleave', () => {
                this.dropZone.classList.remove('drag-over');
            });

            this.dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                this.dropZone.classList.remove('drag-over');
                if (e.dataTransfer.files.length) {
                    this.handleFileSelect(e.dataTransfer.files[0]);
                }
            });

            // Click to upload
            this.dropZone.addEventListener('click', (e) => {
                console.log('[Debug] Drop zone clicked');
                e.stopPropagation();
                if (this.fileInput) {
                    this.fileInput.click();
                }
            });
        } else {
            console.error('Drop zone element not found!');
        }

        if (this.fileInput) {
            this.fileInput.addEventListener('change', (e) => {
                console.log('[Debug] File selected');
                if (e.target.files.length) {
                    this.handleFileSelect(e.target.files[0]);
                }
            });
        }

        // Process button
        if (this.processBtn) {
            this.processBtn.addEventListener('click', () => {
                this.processImage();
            });
        }

        // Mode selectors
        if (this.encryptionModeSelect) {
            this.encryptionModeSelect.addEventListener('change', () => {
                this.splitter.setEncryptionMode(this.encryptionModeSelect.value);
                this.updatePreview();
            });
        }

        if (this.processModeSelect) {
            this.processModeSelect.addEventListener('change', () => {
                this.splitter.setProcessMode(this.processModeSelect.value);
                this.updatePreview();
            });
        }

        // Pieplone strategy selector
        if (this.pieploneStrategySelect) {
            this.pieploneStrategySelect.addEventListener('change', () => {
                this.pieplone.setStrategy(this.pieploneStrategySelect.value);
                console.log(`[Pieplone] Strategy changed to: ${this.pieploneStrategySelect.value}`);
            });
        }

        // Set up pieplone state change handler
        this.pieplone.onStateUpdate((state) => {
            this.updatePipelineIndicator(state);
        });
    }

    async loadAdapters() {
        try {
            const response = await fetch('/api/adapters');
            const adapters = await response.json();

            if (this.adapterSelect) {
                this.adapterSelect.innerHTML = '';
                for (const [name, info] of Object.entries(adapters)) {
                    const option = document.createElement('option');
                    option.value = name;
                    option.textContent = `${info.description}${info.available ? '' : ' (unavailable)'}`;
                    option.disabled = !info.available;
                    this.adapterSelect.appendChild(option);
                }
            }
        } catch (error) {
            console.error('Failed to load adapters:', error);
        }
    }

    async handleFileSelect(file) {
        if (!file.type.startsWith('image/')) {
            this.updateStatus('Please select an image file.');
            return;
        }

        // Show loading state immediately
        this.showLoading('Loading image...');

        // Load image
        const img = new Image();
        img.onload = async () => {
            this.currentImage = img;

            if (this.originalPreview) {
                this.originalPreview.src = img.src;
            }

            // Show preview section
            if (this.previewSection) {
                this.previewSection.classList.remove('hidden');
            }
            if (this.resultsSection) {
                this.resultsSection.classList.add('hidden');
            }

            // Detect faces with loading animation
            this.showLoading('🔍 Analyzing image for sensitive areas...');

            try {
                this.detectedFaces = await this.faceDetector.detect(img);
            } catch (error) {
                console.error('Face detection error:', error);
                this.detectedFaces = [];
            }

            // Update preview with detection
            await this.updatePreview();

            // ALWAYS enable process button after image is loaded
            if (this.processBtn) {
                this.processBtn.disabled = false;
                console.log('[Debug] Process button enabled');
            }

            this.hideLoading();

            const faceMsg = this.detectedFaces.length > 0
                ? `Found ${this.detectedFaces.length} face(s) to protect.`
                : 'No faces detected - image will be processed as-is.';
            this.updateStatus(`✅ Ready! ${faceMsg} Click "Process Image" to continue.`);
        };

        img.onerror = () => {
            this.hideLoading();
            this.updateStatus('❌ Failed to load image. Please try another file.');
        };

        img.src = URL.createObjectURL(file);
    }

    showLoading(message) {
        // Show progress container
        const progressContainer = document.getElementById('progress-container');
        if (progressContainer) {
            progressContainer.classList.remove('hidden');
        }
        this.updateStatus(message);
        this.updateProgress(0);

        // Add pulse animation to status
        if (this.statusText) {
            this.statusText.style.animation = 'pulse 1.5s ease-in-out infinite';
        }
    }

    hideLoading() {
        // Remove pulse animation
        if (this.statusText) {
            this.statusText.style.animation = '';
        }
    }

    async updatePreview() {
        if (!this.currentImage) return;

        // Show preview of what will be encrypted
        const previewUrl = this.splitter.getPreview(this.currentImage, this.detectedFaces);
        this.protectedPreview.src = previewUrl;
    }

    async processImage() {
        if (!this.currentImage || this.isProcessing) return;

        this.isProcessing = true;
        this.processBtn.disabled = true;

        const prompt = this.promptInput.value || 'Apply artistic filter';
        const adapter = this.adapterSelect.value;

        try {
            // Reset pipeline indicator
            this.resetPipelineIndicator();
            this.setPipelineStep('upload', 'completed');

            if (this.usePieplone) {
                // Use Pieplone one-way pipeline
                await this.processWithPieplone(prompt, adapter);
            } else {
                // Use legacy processing
                await this.processLegacy(prompt, adapter);
            }

        } catch (error) {
            console.error('Processing error:', error);
            this.updateStatus(`❌ Error: ${error.message}`);
        } finally {
            this.isProcessing = false;
            this.processBtn.disabled = false;
        }
    }

    async processWithPieplone(prompt, adapter) {
        // Step 1: Prepare regions from detected faces
        const regions = this.detectedFaces.map(face => ({
            x: face.x,
            y: face.y,
            width: face.width,
            height: face.height
        }));

        // Update stats panel with pieplone info
        this.updatePieploneStats(regions.length);

        // Step 2: Process through pieplone pipeline
        // The pipeline handles everything: protect -> send -> reconstruct
        const result = await this.pieplone.process(
            this.currentImage,
            prompt,
            adapter,
            regions
        );

        // Step 3: Display result
        this.resultImage.src = result.imageUrl;
        this.resultsSection.classList.remove('hidden');

        this.updateStatus(`✅ Done! Processed via Pieplone (${result.strategy} strategy)`);
    }

    async processLegacy(prompt, adapter) {
        // Step 1: Protect the image
        this.updateStatus('Encrypting sensitive regions...');
        this.updateProgress(10);

        this.protectedData = await this.splitter.processImage(
            this.currentImage,
            this.detectedFaces
        );

        // Update stats
        this.updateStats(this.protectedData.stats);

        // Step 2: Send ONE protected image to LLM
        this.updateStatus('Sending to AI (single API call)...');
        this.updateProgress(30);

        const processedImageUrl = await this.sendToLLM(
            this.protectedData.protectedImage,
            prompt,
            adapter
        );

        this.updateProgress(70);

        // Step 3: Decrypt result if needed
        this.updateStatus('Decrypting result...');

        // Load processed image
        const processedImg = await this.loadImage(processedImageUrl);

        // Decrypt (only if using reversible encryption)
        let finalUrl;
        if (this.protectedData.encryptionMode !== 'kanon') {
            finalUrl = this.splitter.decryptResult(processedImg, this.protectedData.regions);
        } else {
            finalUrl = processedImageUrl;
        }

        this.updateProgress(100);

        // Show result
        this.resultImage.src = finalUrl;
        this.resultsSection.classList.remove('hidden');

        this.updateStatus('✅ Done! Image processed with privacy preserved.');
    }

    async sendToLLM(protectedImageUrl, prompt, adapter) {
        // Convert data URL to blob
        const response = await fetch(protectedImageUrl);
        const blob = await response.blob();

        // Send to backend
        const formData = new FormData();
        formData.append('image', blob, 'protected.jpg');
        formData.append('prompt', prompt);
        formData.append('adapter', adapter);

        const apiResponse = await fetch('/api/process-single', {
            method: 'POST',
            body: formData
        });

        if (!apiResponse.ok) {
            throw new Error('API request failed');
        }

        const result = await apiResponse.json();

        // Return the processed image URL
        return `data:image/jpeg;base64,${result.image}`;
    }

    loadImage(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
    }

    updateStatus(message) {
        if (this.statusText) {
            this.statusText.textContent = message;
        }
        console.log('[Status]', message);
    }

    updateProgress(percent) {
        if (this.progressBar) {
            this.progressBar.style.width = `${percent}%`;
        }
    }

    updateStats(stats) {
        if (this.statsPanel) {
            this.statsPanel.innerHTML = `
                <div class="stat">
                    <span class="stat-label">🔒 Regions Encrypted</span>
                    <span class="stat-value">${stats.encrypted}</span>
                </div>
                <div class="stat">
                    <span class="stat-label">📡 API Calls</span>
                    <span class="stat-value">${stats.total}</span>
                </div>
                <div class="stat">
                    <span class="stat-label">👤 Faces Detected</span>
                    <span class="stat-value">${stats.facesDetected || 0}</span>
                </div>
                <div class="stat">
                    <span class="stat-label">🛡️ Mode</span>
                    <span class="stat-value">${this.splitter.encryptionMode.toUpperCase()}</span>
                </div>
            `;
            this.statsPanel.classList.remove('hidden');
        }
    }

    updatePieploneStats(facesCount) {
        const strategy = this.pieploneStrategySelect?.value || 'smart';
        if (this.statsPanel) {
            this.statsPanel.innerHTML = `
                <div class="stat">
                    <span class="stat-label">🧬 Pipeline</span>
                    <span class="stat-value">Pieplone</span>
                </div>
                <div class="stat">
                    <span class="stat-label">🧠 Strategy</span>
                    <span class="stat-value">${strategy.toUpperCase()}</span>
                </div>
                <div class="stat">
                    <span class="stat-label">👤 Faces</span>
                    <span class="stat-value">${facesCount}</span>
                </div>
                <div class="stat">
                    <span class="stat-label">📡 API Calls</span>
                    <span class="stat-value">1</span>
                </div>
            `;
            this.statsPanel.classList.remove('hidden');
        }
    }

    updatePipelineIndicator(state) {
        const stageMap = {
            'idle': [],
            'preparing': ['upload'],
            'sending': ['upload', 'protect'],
            'processing': ['upload', 'protect', 'llm'],
            'reconstructing': ['upload', 'protect', 'llm', 'reconstruct'],
            'done': ['upload', 'protect', 'llm', 'reconstruct', 'result'],
            'error': []
        };

        const completedSteps = stageMap[state.stage] || [];
        const currentStep = completedSteps[completedSteps.length - 1];

        // Update each step
        const steps = ['upload', 'protect', 'llm', 'reconstruct', 'result'];
        steps.forEach(step => {
            const el = this.pipelineIndicator?.querySelector(`[data-step="${step}"]`);
            if (el) {
                el.classList.remove('active', 'completed');
                if (step === currentStep && state.stage !== 'done') {
                    el.classList.add('active');
                } else if (completedSteps.includes(step)) {
                    el.classList.add('completed');
                }
            }
        });

        // Update status text
        const statusMessages = {
            'idle': 'Ready',
            'preparing': '📤 Preparing image...',
            'sending': '🔐 Applying privacy protection...',
            'processing': '🤖 Processing with AI...',
            'reconstructing': '🔓 Reconstructing result...',
            'done': '✨ Complete!',
            'error': `❌ Error: ${state.error}`
        };

        this.updateStatus(statusMessages[state.stage] || 'Processing...');
        this.updateProgress(state.progress);
    }

    resetPipelineIndicator() {
        const steps = this.pipelineIndicator?.querySelectorAll('.pipeline-step');
        steps?.forEach(step => {
            step.classList.remove('active', 'completed');
        });
    }

    setPipelineStep(stepName, status) {
        const el = this.pipelineIndicator?.querySelector(`[data-step="${stepName}"]`);
        if (el) {
            el.classList.remove('active', 'completed');
            if (status === 'active') {
                el.classList.add('active');
            } else if (status === 'completed') {
                el.classList.add('completed');
            }
        }
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new PrivacyAIApp();
});
