/**
 * Pieplone Privacy Pipeline
 * One-way image privacy pipeline for LLM processing
 * Images flow: Client → Backend (protect) → LLM → Reconstruction Layer → Client
 */

class PieplonePipeline {
    constructor() {
        this.crypto = window.VisualCrypto ? new VisualCrypto() : null;
        this.currentStrategy = 'smart';
        this.pipelineMetadata = null;
        this.reconstructionData = null;

        // Available strategies
        this.strategies = {
            smart: {
                name: 'Smart Protection',
                description: 'Color shift + region blur',
                icon: '🧠'
            },
            grid: {
                name: 'Grid Shuffle',
                description: 'Scramble image grid cells',
                icon: '🔲'
            },
            channel: {
                name: 'Channel Swap',
                description: 'Scramble RGB channels',
                icon: '🎨'
            },
            noise: {
                name: 'Noise Mask',
                description: 'XOR noise on regions',
                icon: '📡'
            }
        };

        // Pipeline state
        this.state = {
            stage: 'idle', // idle, preparing, sending, processing, reconstructing, done
            progress: 0,
            error: null
        };

        this.onStateChange = null; // Callback for state changes
    }

    /**
     * Set privacy strategy
     * @param {string} strategy - 'smart', 'grid', 'channel', 'noise'
     */
    setStrategy(strategy) {
        if (this.strategies[strategy]) {
            this.currentStrategy = strategy;
            console.log(`[Pieplone] Strategy set to: ${strategy}`);
        }
    }

    /**
     * Set state change callback
     * @param {Function} callback - Called with new state on changes
     */
    onStateUpdate(callback) {
        this.onStateChange = callback;
    }

    /**
     * Update pipeline state
     */
    _updateState(stage, progress, error = null) {
        this.state = { stage, progress, error };
        if (this.onStateChange) {
            this.onStateChange(this.state);
        }
    }

    /**
     * Process image through the Pieplone pipeline
     * @param {HTMLImageElement|string} image - Image element or data URL
     * @param {string} prompt - Prompt for LLM processing
     * @param {string} adapter - LLM adapter to use
     * @param {Array} regions - Sensitive regions [{x, y, width, height}]
     * @returns {Object} Result with image and metadata
     */
    async process(image, prompt, adapter = 'mock', regions = []) {
        try {
            // Stage 1: Preparing
            this._updateState('preparing', 10);

            // Convert image to blob
            const imageBlob = await this._imageToBlob(image);

            // Stage 2: Sending to backend
            this._updateState('sending', 25);

            // Prepare form data
            const formData = new FormData();
            formData.append('image', imageBlob, 'image.jpg');
            formData.append('strategy', this.currentStrategy);
            formData.append('adapter', adapter);
            formData.append('prompt', prompt);
            formData.append('regions', JSON.stringify(regions));

            // Stage 3: Processing (backend + LLM)
            this._updateState('processing', 40);

            const response = await fetch('/api/pieplone', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({ detail: 'Unknown error' }));
                throw new Error(error.detail || 'Pipeline request failed');
            }

            this._updateState('processing', 70);

            const result = await response.json();

            // Store reconstruction data
            this.reconstructionData = result.reconstruction;
            this.pipelineMetadata = result;

            // Stage 4: Reconstructing (client-side)
            this._updateState('reconstructing', 85);

            // Apply client-side reconstruction if needed
            const finalImage = await this._reconstructImage(result);

            // Stage 5: Done
            this._updateState('done', 100);

            return {
                success: true,
                imageUrl: finalImage,
                metadata: result.reconstruction,
                pipeline: result.pipeline,
                strategy: this.currentStrategy
            };

        } catch (error) {
            console.error('[Pieplone] Pipeline error:', error);
            this._updateState('error', 0, error.message);
            throw error;
        }
    }

    /**
     * Convert image element or data URL to blob
     */
    async _imageToBlob(image) {
        // If it's a data URL
        if (typeof image === 'string' && image.startsWith('data:')) {
            const response = await fetch(image);
            return response.blob();
        }

        // If it's an image element
        if (image instanceof HTMLImageElement) {
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth || image.width;
            canvas.height = image.naturalHeight || image.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);

            return new Promise(resolve => {
                canvas.toBlob(resolve, 'image/jpeg', 0.9);
            });
        }

        // If it's already a blob
        if (image instanceof Blob) {
            return image;
        }

        throw new Error('Invalid image input');
    }

    /**
     * Apply client-side reconstruction to the result
     */
    async _reconstructImage(result) {
        const imageData = result.image;
        const metadata = result.reconstruction?.metadata;

        if (!metadata) {
            // No reconstruction needed
            return `data:image/jpeg;base64,${imageData}`;
        }

        // For now, we return the LLM-processed image directly
        // Client-side reconstruction for reversible strategies would go here
        // The backend already handles the main processing, so this is mostly
        // for client-side visual enhancements

        const imageUrl = `data:image/jpeg;base64,${imageData}`;

        // If we have crypto and it's a reversible strategy, attempt reconstruction
        if (this.crypto && metadata.strategy !== 'smart') {
            // Additional client-side processing could happen here
            // For now, the backend handles all reconstruction prep
            console.log(`[Pieplone] Strategy ${metadata.strategy} processed by backend`);
        }

        return imageUrl;
    }

    /**
     * Get current pipeline metadata
     */
    getMetadata() {
        return this.pipelineMetadata;
    }

    /**
     * Get available strategies
     */
    getStrategies() {
        return this.strategies;
    }

    /**
     * Get current state
     */
    getState() {
        return this.state;
    }

    /**
     * Reset pipeline state
     */
    reset() {
        this.pipelineMetadata = null;
        this.reconstructionData = null;
        this._updateState('idle', 0);
    }
}

// Export for use in app
window.PieplonePipeline = PieplonePipeline;
