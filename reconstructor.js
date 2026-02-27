/**
 * Image Reconstructor
 * Reassembles processed segments back into a complete image
 * All processing happens client-side in the browser
 */

class ImageReconstructor {
    constructor() {
        this.blendEdges = true;
        this.blendSize = 4; // Pixels to blend at edges
    }

    /**
     * Reconstruct image from processed segments
     * @param {Array<{canvas: HTMLCanvasElement, originalPosition: {x: number, y: number, width: number, height: number}}>} segments
     * @param {number} originalWidth - Original image width
     * @param {number} originalHeight - Original image height
     * @returns {HTMLCanvasElement} - Reconstructed image
     */
    reconstruct(segments, originalWidth, originalHeight) {
        const resultCanvas = document.createElement('canvas');
        resultCanvas.width = originalWidth;
        resultCanvas.height = originalHeight;
        const ctx = resultCanvas.getContext('2d');

        // Sort segments by original position (row-major order)
        const sortedSegments = [...segments].sort((a, b) => {
            const posA = a.originalPosition.y * 1000 + a.originalPosition.x;
            const posB = b.originalPosition.y * 1000 + b.originalPosition.x;
            return posA - posB;
        });

        // Draw each segment at its original position
        for (const segment of sortedSegments) {
            const pos = segment.originalPosition;
            ctx.drawImage(
                segment.canvas,
                0, 0, segment.canvas.width, segment.canvas.height,
                pos.x, pos.y, pos.width, pos.height
            );
        }

        // Optionally blend edges to reduce visible seams
        if (this.blendEdges) {
            this.applyEdgeBlending(resultCanvas, sortedSegments);
        }

        return resultCanvas;
    }

    /**
     * Apply edge blending to reduce visible seams between segments
     * @param {HTMLCanvasElement} canvas - The reconstructed canvas
     * @param {Array} segments - The segments with position info
     */
    applyEdgeBlending(canvas, segments) {
        const ctx = canvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        // Get unique grid lines
        const gridLinesX = [...new Set(segments.map(s => s.originalPosition.x))].filter(x => x > 0);
        const gridLinesY = [...new Set(segments.map(s => s.originalPosition.y))].filter(y => y > 0);

        const blendSize = this.blendSize;

        // Blend along vertical grid lines
        for (const lineX of gridLinesX) {
            const startX = Math.max(0, Math.floor(lineX) - blendSize);
            const endX = Math.min(canvas.width - 1, Math.floor(lineX) + blendSize);

            for (let y = 0; y < canvas.height; y++) {
                for (let x = startX; x <= endX; x++) {
                    const idx = (y * canvas.width + x) * 4;

                    // Simple blur effect at seams
                    if (x > 0 && x < canvas.width - 1) {
                        const leftIdx = (y * canvas.width + (x - 1)) * 4;
                        const rightIdx = (y * canvas.width + (x + 1)) * 4;

                        for (let c = 0; c < 3; c++) {
                            data[idx + c] = Math.round(
                                data[leftIdx + c] * 0.25 +
                                data[idx + c] * 0.5 +
                                data[rightIdx + c] * 0.25
                            );
                        }
                    }
                }
            }
        }

        // Blend along horizontal grid lines
        for (const lineY of gridLinesY) {
            const startY = Math.max(0, Math.floor(lineY) - blendSize);
            const endY = Math.min(canvas.height - 1, Math.floor(lineY) + blendSize);

            for (let x = 0; x < canvas.width; x++) {
                for (let y = startY; y <= endY; y++) {
                    const idx = (y * canvas.width + x) * 4;

                    if (y > 0 && y < canvas.height - 1) {
                        const topIdx = ((y - 1) * canvas.width + x) * 4;
                        const bottomIdx = ((y + 1) * canvas.width + x) * 4;

                        for (let c = 0; c < 3; c++) {
                            data[idx + c] = Math.round(
                                data[topIdx + c] * 0.25 +
                                data[idx + c] * 0.5 +
                                data[bottomIdx + c] * 0.25
                            );
                        }
                    }
                }
            }
        }

        ctx.putImageData(imageData, 0, 0);
    }

    /**
     * Create a comparison view (side by side or overlay)
     * @param {HTMLCanvasElement} original - Original image canvas
     * @param {HTMLCanvasElement} result - Reconstructed result canvas
     * @param {string} mode - 'side-by-side' or 'overlay'
     * @returns {HTMLCanvasElement}
     */
    createComparison(original, result, mode = 'side-by-side') {
        const comparisonCanvas = document.createElement('canvas');
        const ctx = comparisonCanvas.getContext('2d');

        if (mode === 'side-by-side') {
            comparisonCanvas.width = original.width * 2 + 20;
            comparisonCanvas.height = original.height;

            ctx.fillStyle = '#1a1a25';
            ctx.fillRect(0, 0, comparisonCanvas.width, comparisonCanvas.height);

            ctx.drawImage(original, 0, 0);
            ctx.drawImage(result, original.width + 20, 0);

            // Labels
            ctx.fillStyle = 'white';
            ctx.font = '16px Inter, sans-serif';
            ctx.fillText('Original', 10, 25);
            ctx.fillText('Generated', original.width + 30, 25);
        } else {
            // Overlay mode - split down the middle
            comparisonCanvas.width = original.width;
            comparisonCanvas.height = original.height;

            const midPoint = original.width / 2;

            // Draw left half of original
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, midPoint, original.height);
            ctx.clip();
            ctx.drawImage(original, 0, 0);
            ctx.restore();

            // Draw right half of result
            ctx.save();
            ctx.beginPath();
            ctx.rect(midPoint, 0, midPoint, original.height);
            ctx.clip();
            ctx.drawImage(result, 0, 0);
            ctx.restore();

            // Draw divider line
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(midPoint, 0);
            ctx.lineTo(midPoint, original.height);
            ctx.stroke();
        }

        return comparisonCanvas;
    }

    /**
     * Download canvas as image file
     * @param {HTMLCanvasElement} canvas - Canvas to download
     * @param {string} filename - Download filename
     */
    downloadCanvas(canvas, filename = 'privacy-ai-result.png') {
        const link = document.createElement('a');
        link.download = filename;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }
}

// Export singleton instance
const imageReconstructor = new ImageReconstructor();
