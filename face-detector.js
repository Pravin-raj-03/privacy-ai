/**
 * Face Detector Module
 * Uses TensorFlow.js BlazeFace for client-side face detection
 * All processing happens in the browser - no data sent to server
 */

class FaceDetector {
    constructor() {
        this.model = null;
        this.isLoading = false;
        this.isReady = false;
        this.useMockDetector = false;
    }

    /**
     * Load the BlazeFace model
     * @returns {Promise<void>}
     */
    async load() {
        if (this.isReady) return;
        if (this.isLoading) {
            // Wait for existing load to complete
            while (this.isLoading) {
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            return;
        }

        this.isLoading = true;
        try {
            console.log('Loading BlazeFace model...');

            // Check if BlazeFace is available
            if (typeof blazeface !== 'undefined') {
                this.model = await blazeface.load();
                this.isReady = true;
                console.log('BlazeFace model loaded successfully');
            } else if (typeof window.blazeface !== 'undefined') {
                this.model = await window.blazeface.load();
                this.isReady = true;
                console.log('BlazeFace model loaded from window');
            } else {
                // BlazeFace not available - use mock detector
                console.warn('BlazeFace not available, using mock face detector');
                this.useMockDetector = true;
                this.isReady = true;
            }
        } catch (error) {
            console.error('Failed to load BlazeFace model:', error);
            console.warn('Falling back to mock face detector');
            this.useMockDetector = true;
            this.isReady = true;
        } finally {
            this.isLoading = false;
        }
    }

    /**
     * Detect faces in an image
     * @param {HTMLImageElement|HTMLCanvasElement|HTMLVideoElement} input - Image source
     * @returns {Promise<Array<{x: number, y: number, width: number, height: number}>>}
     */
    async detect(input) {
        if (!this.isReady) {
            await this.load();
        }

        // If using mock detector, return empty array (no faces detected)
        // The user can still process the image without face detection
        if (this.useMockDetector) {
            console.log('Mock detector: no faces returned (BlazeFace unavailable)');
            return [];
        }

        try {
            const predictions = await this.model.estimateFaces(input, false);

            // Transform predictions to bounding box format
            return predictions.map(pred => ({
                x: pred.topLeft[0],
                y: pred.topLeft[1],
                width: pred.bottomRight[0] - pred.topLeft[0],
                height: pred.bottomRight[1] - pred.topLeft[1],
                probability: pred.probability[0]
            }));
        } catch (error) {
            console.error('Face detection failed:', error);
            return [];
        }
    }

    /**
     * Detect faces and return bounding boxes normalized to 0-1 range
     * @param {HTMLCanvasElement} canvas - Canvas with the image
     * @returns {Promise<Array<{x: number, y: number, width: number, height: number}>>}
     */
    async detectNormalized(canvas) {
        const faces = await this.detect(canvas);
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;

        return faces.map(face => ({
            x: face.x / canvasWidth,
            y: face.y / canvasHeight,
            width: face.width / canvasWidth,
            height: face.height / canvasHeight,
            probability: face.probability
        }));
    }
}

// Export for use in app
window.FaceDetector = FaceDetector;

