/**
 * Smart Privacy Splitter v2
 * Adaptive region-based processing instead of naive grid splitting
 * Detects and encrypts only sensitive regions
 */

class SmartSplitter {
    constructor() {
        this.crypto = new VisualCrypto();
        this.processMode = 'smart'; // 'smart', 'full', 'none'
        this.encryptionMode = 'xor'; // 'xor', 'shuffle', 'kanon'
        this.sensitiveRegions = [];
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
    }

    /**
     * Set processing mode
     * @param {string} mode - 'smart' (detect sensitive), 'full' (encrypt all), 'none' (no encryption)
     */
    setProcessMode(mode) {
        this.processMode = mode;
    }

    /**
     * Set encryption mode
     * @param {string} mode - 'xor', 'shuffle', 'kanon'
     */
    setEncryptionMode(mode) {
        this.encryptionMode = mode;
        this.crypto.setMode(mode);
    }

    /**
     * Process image for privacy-preserving LLM transmission
     * @param {HTMLImageElement} image - Source image
     * @param {Array} faceBoxes - Detected face bounding boxes from FaceDetector
     * @returns {Object} Protected image data and metadata
     */
    async processImage(image, faceBoxes = []) {
        // Set up canvas
        this.canvas.width = image.width;
        this.canvas.height = image.height;
        this.ctx.drawImage(image, 0, 0);

        // Clear previous keys
        this.crypto.clearKeys();
        this.sensitiveRegions = [];

        if (this.processMode === 'none') {
            // No encryption - return original
            return {
                protectedImage: this.canvas.toDataURL('image/jpeg', 0.9),
                regions: [],
                mode: 'none',
                stats: { encrypted: 0, total: 0 }
            };
        }

        if (this.processMode === 'full') {
            // Encrypt entire image as one region
            return this.processFullImage();
        }

        // Smart mode: encrypt only sensitive regions
        return this.processSmartMode(faceBoxes);
    }

    /**
     * Smart mode: Only encrypt detected sensitive regions
     */
    async processSmartMode(faceBoxes) {
        const regions = [];

        // Expand face boxes slightly for better coverage
        const expandedBoxes = faceBoxes.map((box, index) => {
            // Ensure all input values are numbers
            const bx = Number(box.x) || 0;
            const by = Number(box.y) || 0;
            const bw = Number(box.width) || 50;
            const bh = Number(box.height) || 50;

            const padding = 0.15; // 15% padding
            const x = Math.floor(Math.max(0, bx - bw * padding));
            const y = Math.floor(Math.max(0, by - bh * padding));
            const width = Math.floor(Math.min(this.canvas.width - x, bw * (1 + padding * 2)));
            const height = Math.floor(Math.min(this.canvas.height - y, bh * (1 + padding * 2)));

            return {
                id: `face_${index}`,
                x: Math.max(1, x),
                y: Math.max(1, y),
                width: Math.max(1, width),
                height: Math.max(1, height),
                type: 'face'
            };
        });

        // Process each sensitive region
        for (const region of expandedBoxes) {
            // Extract region
            const regionData = this.ctx.getImageData(
                region.x, region.y, region.width, region.height
            );

            // Encrypt the region
            const encryptedData = this.crypto.encrypt(regionData, region.id);

            // Put encrypted data back
            this.ctx.putImageData(encryptedData, region.x, region.y);

            // Store region info
            regions.push({
                ...region,
                encrypted: true,
                encryptionMode: this.encryptionMode
            });

            this.sensitiveRegions.push(region);
        }

        return {
            protectedImage: this.canvas.toDataURL('image/jpeg', 0.9),
            regions: regions,
            mode: 'smart',
            encryptionMode: this.encryptionMode,
            stats: {
                encrypted: regions.length,
                total: 1, // Single API call
                facesDetected: faceBoxes.length
            }
        };
    }

    /**
     * Full mode: Encrypt entire image
     */
    processFullImage() {
        const fullData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        const encryptedData = this.crypto.encrypt(fullData, 'full_image');
        this.ctx.putImageData(encryptedData, 0, 0);

        return {
            protectedImage: this.canvas.toDataURL('image/jpeg', 0.9),
            regions: [{
                id: 'full_image',
                x: 0,
                y: 0,
                width: this.canvas.width,
                height: this.canvas.height,
                type: 'full',
                encrypted: true
            }],
            mode: 'full',
            encryptionMode: this.encryptionMode,
            stats: { encrypted: 1, total: 1 }
        };
    }

    /**
     * Decrypt regions in processed result from LLM
     * @param {HTMLImageElement} processedImage - Image received from LLM
     * @param {Array} regions - Region metadata from processImage
     * @returns {string} Decrypted image as data URL
     */
    decryptResult(processedImage, regions) {
        // Set up canvas with processed image
        this.canvas.width = processedImage.width;
        this.canvas.height = processedImage.height;
        this.ctx.drawImage(processedImage, 0, 0);

        // Decrypt each encrypted region
        for (const region of regions) {
            if (!region.encrypted) continue;

            // K-anonymity is not reversible
            if (region.encryptionMode === 'kanon') continue;

            // Extract region from result (ensure integer coords)
            const rx = Math.floor(Number(region.x) || 0);
            const ry = Math.floor(Number(region.y) || 0);
            const rw = Math.floor(Number(region.width) || 1);
            const rh = Math.floor(Number(region.height) || 1);

            const regionData = this.ctx.getImageData(rx, ry, rw, rh);

            // Decrypt
            const decryptedData = this.crypto.decrypt(regionData, region.id);

            // Put back
            this.ctx.putImageData(decryptedData, region.x, region.y);
        }

        return this.canvas.toDataURL('image/jpeg', 0.9);
    }

    /**
     * Get visualization of what will be encrypted
     * @param {HTMLImageElement} image - Source image
     * @param {Array} faceBoxes - Detected faces
     * @returns {string} Preview image with highlighted regions
     */
    getPreview(image, faceBoxes) {
        // Draw original
        this.canvas.width = image.width;
        this.canvas.height = image.height;
        this.ctx.drawImage(image, 0, 0);

        // Highlight sensitive regions
        this.ctx.strokeStyle = '#ff4444';
        this.ctx.lineWidth = 3;
        this.ctx.fillStyle = 'rgba(255, 68, 68, 0.2)';

        for (const box of faceBoxes) {
            const padding = 0.15;
            const x = Math.max(0, box.x - box.width * padding);
            const y = Math.max(0, box.y - box.height * padding);
            const width = Math.min(this.canvas.width - x, box.width * (1 + padding * 2));
            const height = Math.min(this.canvas.height - y, box.height * (1 + padding * 2));

            this.ctx.strokeRect(x, y, width, height);
            this.ctx.fillRect(x, y, width, height);

            // Label
            this.ctx.fillStyle = '#ff4444';
            this.ctx.font = '12px sans-serif';
            this.ctx.fillText('🔒 Encrypted', x + 5, y + height - 5);
            this.ctx.fillStyle = 'rgba(255, 68, 68, 0.2)';
        }

        return this.canvas.toDataURL('image/png');
    }

    /**
     * Get stored keys (for debugging/stats)
     */
    getKeys() {
        return this.crypto.getStats();
    }
}

// Export for use in app
window.SmartSplitter = SmartSplitter;
