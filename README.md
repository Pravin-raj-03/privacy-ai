# Privacy-AI 🔒

A privacy-preserving image processing interface that strategically splits images to protect faces and other critical features before sending to AI models.

## 🔐 Privacy Guarantees

- **100% Client-Side Processing**: Your original image NEVER leaves your browser
- **Face Protection**: Detected faces are automatically split across multiple tiles
- **No Server Storage**: The backend proxy only passes data through - no logging, no storage
- **Shuffled Segments**: Tiles are sent in random order, breaking spatial context

## 🚀 Quick Start

### 1. Install Dependencies

```bash
cd /home/pravin-raj/Desktop/Privacy-ai
pip install -r requirements.txt
```

### 2. Run the Server

```bash
cd /home/pravin-raj/Desktop/Privacy-ai
uvicorn backend.main:app --reload --port 8000
```

### 3. Open in Browser

Navigate to: `http://localhost:8000`

## 🎨 Features

- **Drag & Drop Upload**: Easy image upload with instant preview
- **Face Detection**: TensorFlow.js BlazeFace runs entirely in your browser
- **Grid Customization**: Choose 3×3 or 4×4 splitting
- **Multiple AI Models**: Pluggable adapters for OpenAI, Gemini, Stability AI
- **Mock Mode**: Test without API keys using local filters
- **Image Reconstruction**: Seamless reassembly with edge blending

## 🔧 Configuration

Copy `.env.example` to `.env` and add your API keys (optional):

```bash
cp .env.example .env
```

## 📁 Project Structure

```
Privacy-ai/
├── index.html          # Main UI
├── styles.css          # Dark theme styling
├── app.js              # Main application logic
├── face-detector.js    # TensorFlow.js face detection
├── splitter.js         # Privacy-aware image splitting
├── reconstructor.js    # Image reassembly
├── backend/
│   ├── main.py         # FastAPI proxy server
│   └── llm_adapters.py # Pluggable LLM interfaces
├── requirements.txt    # Python dependencies
└── .env.example        # Environment template
```

## 🛡️ How It Works

1. **Upload**: Select an image (stays in browser memory)
2. **Detect**: TensorFlow.js finds faces in-browser
3. **Split**: Image divided into tiles, grid shifted to split faces
4. **Shuffle**: Tiles reordered randomly
5. **Process**: Each tile sent separately to AI (no context)
6. **Reconstruct**: Processed tiles reassembled locally

## 📝 License

MIT License
