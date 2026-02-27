/**
 * Visual Cryptography Module
 * Provides reversible visual encryption for privacy-preserving image processing
 * All operations happen client-side - no keys leave the browser
 */

class VisualCrypto {
    constructor() {
        this.keys = new Map(); // Store encryption keys for reversal
        this.mode = 'xor'; // 'xor', 'shuffle', 'kanon'
    }

    /**
     * Set encryption mode
     * @param {string} mode - 'xor', 'shuffle', or 'kanon'
     */
    setMode(mode) {
        this.mode = mode;
        console.log(`Visual crypto mode set to: ${mode}`);
    }

    /**
     * Encrypt a region of the image
     * @param {ImageData} imageData - The region to encrypt
     * @param {string} regionId - Unique ID for this region (for key storage)
     * @returns {ImageData} Encrypted image data
     */
    encrypt(imageData, regionId) {
        switch (this.mode) {
            case 'xor':
                return this.xorEncrypt(imageData, regionId);
            case 'shuffle':
                return this.shuffleEncrypt(imageData, regionId);
            case 'kanon':
                return this.kAnonEncrypt(imageData, regionId);
            default:
                return this.xorEncrypt(imageData, regionId);
        }
    }

    /**
     * Decrypt a region of the image
     * @param {ImageData} imageData - The encrypted region
     * @param {string} regionId - The region ID used during encryption
     * @returns {ImageData} Decrypted image data
     */
    decrypt(imageData, regionId) {
        switch (this.mode) {
            case 'xor':
                return this.xorDecrypt(imageData, regionId);
            case 'shuffle':
                return this.shuffleDecrypt(imageData, regionId);
            case 'kanon':
                // K-anonymity is not reversible by design
                return imageData;
            default:
                return this.xorDecrypt(imageData, regionId);
        }
    }

    // ==================== XOR Encryption ====================

    /**
     * XOR-based visual encryption
     * Original ⊕ Key = Encrypted (looks like noise)
     * Encrypted ⊕ Key = Original (perfect reversal)
     */
    xorEncrypt(imageData, regionId) {
        const data = imageData.data;
        const key = this.generateRandomKey(data.length);

        // Store key for later decryption
        this.keys.set(regionId, { type: 'xor', key: key });

        // XOR each pixel with key
        const encrypted = new Uint8ClampedArray(data.length);
        for (let i = 0; i < data.length; i += 4) {
            encrypted[i] = data[i] ^ key[i];         // R
            encrypted[i + 1] = data[i + 1] ^ key[i + 1]; // G
            encrypted[i + 2] = data[i + 2] ^ key[i + 2]; // B
            encrypted[i + 3] = data[i + 3];          // Keep alpha unchanged
        }

        return new ImageData(encrypted, imageData.width, imageData.height);
    }

    xorDecrypt(imageData, regionId) {
        const keyData = this.keys.get(regionId);
        if (!keyData || keyData.type !== 'xor') {
            console.warn(`No XOR key found for region: ${regionId}`);
            return imageData;
        }

        const data = imageData.data;
        const key = keyData.key;

        // XOR again to reverse
        const decrypted = new Uint8ClampedArray(data.length);
        for (let i = 0; i < data.length; i += 4) {
            decrypted[i] = data[i] ^ key[i];
            decrypted[i + 1] = data[i + 1] ^ key[i + 1];
            decrypted[i + 2] = data[i + 2] ^ key[i + 2];
            decrypted[i + 3] = data[i + 3];
        }

        return new ImageData(decrypted, imageData.width, imageData.height);
    }

    // ==================== Pixel Shuffle Encryption ====================

    /**
     * Shuffle pixels using a seeded PRNG
     * Creates unrecognizable pattern but perfectly reversible
     */
    shuffleEncrypt(imageData, regionId) {
        const width = imageData.width;
        const height = imageData.height;
        const data = imageData.data;

        // Generate seed and shuffle map
        const seed = this.generateSeed();
        const pixelCount = width * height;
        const shuffleMap = this.generateShuffleMap(pixelCount, seed);

        // Store for reversal
        this.keys.set(regionId, { type: 'shuffle', seed: seed, shuffleMap: shuffleMap });

        // Create shuffled image
        const shuffled = new Uint8ClampedArray(data.length);

        for (let i = 0; i < pixelCount; i++) {
            const srcIdx = i * 4;
            const dstIdx = shuffleMap[i] * 4;

            shuffled[dstIdx] = data[srcIdx];
            shuffled[dstIdx + 1] = data[srcIdx + 1];
            shuffled[dstIdx + 2] = data[srcIdx + 2];
            shuffled[dstIdx + 3] = data[srcIdx + 3];
        }

        return new ImageData(shuffled, width, height);
    }

    shuffleDecrypt(imageData, regionId) {
        const keyData = this.keys.get(regionId);
        if (!keyData || keyData.type !== 'shuffle') {
            console.warn(`No shuffle key found for region: ${regionId}`);
            return imageData;
        }

        const width = imageData.width;
        const height = imageData.height;
        const data = imageData.data;
        const shuffleMap = keyData.shuffleMap;

        // Reverse the shuffle
        const pixelCount = width * height;
        const unshuffled = new Uint8ClampedArray(data.length);

        for (let i = 0; i < pixelCount; i++) {
            const srcIdx = shuffleMap[i] * 4;
            const dstIdx = i * 4;

            unshuffled[dstIdx] = data[srcIdx];
            unshuffled[dstIdx + 1] = data[srcIdx + 1];
            unshuffled[dstIdx + 2] = data[srcIdx + 2];
            unshuffled[dstIdx + 3] = data[srcIdx + 3];
        }

        return new ImageData(unshuffled, width, height);
    }

    // ==================== K-Anonymity Encryption ====================

    /**
     * K-Anonymity: Replace face with averaged generic face
     * NOT reversible - for maximum privacy when original not needed
     */
    kAnonEncrypt(imageData, regionId) {
        const width = imageData.width;
        const height = imageData.height;
        const data = imageData.data;

        // Create anonymized version: apply heavy blur + color averaging
        const anonymized = new Uint8ClampedArray(data.length);

        // Calculate average color
        let avgR = 0, avgG = 0, avgB = 0;
        const pixelCount = width * height;

        for (let i = 0; i < data.length; i += 4) {
            avgR += data[i];
            avgG += data[i + 1];
            avgB += data[i + 2];
        }

        avgR = Math.round(avgR / pixelCount);
        avgG = Math.round(avgG / pixelCount);
        avgB = Math.round(avgB / pixelCount);

        // Apply skin-tone normalized placeholder with gradient
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;

                // Create circular gradient (face-like shape)
                const cx = width / 2;
                const cy = height / 2;
                const dx = (x - cx) / cx;
                const dy = (y - cy) / cy;
                const dist = Math.sqrt(dx * dx + dy * dy);

                // Blend with average color
                const t = Math.min(1, dist);
                const skinTone = { r: 220, g: 190, b: 170 }; // Generic skin tone

                anonymized[i] = Math.round(skinTone.r * (1 - t * 0.3) + avgR * (t * 0.3));
                anonymized[i + 1] = Math.round(skinTone.g * (1 - t * 0.3) + avgG * (t * 0.3));
                anonymized[i + 2] = Math.round(skinTone.b * (1 - t * 0.3) + avgB * (t * 0.3));
                anonymized[i + 3] = data[i + 3]; // Keep alpha
            }
        }

        // Store original for comparison (but not for reversal)
        this.keys.set(regionId, { type: 'kanon', original: data.slice() });

        return new ImageData(anonymized, width, height);
    }

    // ==================== Utility Functions ====================

    generateRandomKey(length) {
        const key = new Uint8Array(length);
        crypto.getRandomValues(key);
        return key;
    }

    generateSeed() {
        const array = new Uint32Array(1);
        crypto.getRandomValues(array);
        return array[0];
    }

    generateShuffleMap(size, seed) {
        // Fisher-Yates shuffle with seeded PRNG
        const map = Array.from({ length: size }, (_, i) => i);
        const rng = this.seededRandom(seed);

        for (let i = size - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [map[i], map[j]] = [map[j], map[i]];
        }

        return map;
    }

    seededRandom(seed) {
        // Mulberry32 PRNG
        return function () {
            let t = seed += 0x6D2B79F5;
            t = Math.imul(t ^ t >>> 15, t | 1);
            t ^= t + Math.imul(t ^ t >>> 7, t | 61);
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /**
     * Clear all stored keys
     */
    clearKeys() {
        this.keys.clear();
    }

    /**
     * Check if a region has stored keys
     */
    hasKey(regionId) {
        return this.keys.has(regionId);
    }

    /**
     * Get encryption statistics
     */
    getStats() {
        return {
            mode: this.mode,
            storedKeys: this.keys.size,
            regions: Array.from(this.keys.keys())
        };
    }
}

// Export for use in app
window.VisualCrypto = VisualCrypto;
