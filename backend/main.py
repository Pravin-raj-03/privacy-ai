"""
Privacy-AI Backend Proxy
Stateless proxy for LLM API calls - NO image storage, NO logging
Keeps API keys server-side for security
"""

import os
import io
from typing import Optional
from fastapi import FastAPI, UploadFile, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import Response, FileResponse
from dotenv import load_dotenv

from .llm_adapters import get_adapter, MockAdapter
from .privacy_processor import privacy_processor, reconstruction_layer

load_dotenv()

app = FastAPI(
    title="Privacy-AI Proxy",
    description="Stateless proxy for privacy-preserving image processing",
    version="1.0.0"
)

# CORS for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/api/process")
async def process_segment(
    segment: UploadFile,
    llm: str = Form(default="mock"),
    prompt: str = Form(default="Apply artistic transformation")
):
    """
    Process a single image segment through the specified LLM.
    
    PRIVACY GUARANTEES:
    - No logging of image data
    - No storage of images
    - Pass-through only to LLM API
    """
    try:
        # Read segment data (kept in memory only)
        segment_data = await segment.read()
        
        # Get the appropriate adapter
        adapter = get_adapter(llm)
        
        # Process through LLM
        result_data = await adapter.process(segment_data, prompt)
        
        # Return processed image
        return Response(
            content=result_data,
            media_type="image/jpeg"
        )
        
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        # Log error but NOT the image data
        print(f"Processing error (llm={llm}): {type(e).__name__}")
        raise HTTPException(status_code=500, detail="Processing failed")


@app.post("/api/process-single")
async def process_single_image(
    image: UploadFile,
    adapter: str = Form(default="mock"),
    prompt: str = Form(default="Apply artistic transformation")
):
    """
    Process a SINGLE protected image through the LLM (v2 architecture).
    
    This endpoint receives ONE image with encrypted sensitive regions,
    processes it, and returns the result.
    
    PRIVACY GUARANTEES:
    - Sensitive regions are already encrypted client-side
    - No logging of image data
    - No storage of images
    - Single API call (efficient)
    """
    import base64
    try:
        # Read image data (kept in memory only)
        image_data = await image.read()
        
        # Get the appropriate adapter
        llm_adapter = get_adapter(adapter)
        
        # Process through LLM
        result_data = await llm_adapter.process(image_data, prompt)
        
        # Return as base64 for easy frontend handling
        result_b64 = base64.b64encode(result_data).decode('utf-8')
        
        return {
            "success": True,
            "image": result_b64,
            "adapter": adapter
        }
        
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"Processing error (adapter={adapter}): {type(e).__name__}: {e}")
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")


@app.post("/api/pieplone")
async def pieplone_process(
    image: UploadFile,
    strategy: str = Form(default="smart"),
    adapter: str = Form(default="mock"),
    prompt: str = Form(default="Process this image"),
    regions: str = Form(default="[]")  # JSON array of {x, y, width, height}
):
    """
    Pieplone one-way privacy pipeline endpoint.
    
    Flow:
    1. Receive image from client
    2. Apply privacy strategy (fragment/encrypt)
    3. Send protected image to LLM
    4. Pass LLM output through reconstruction layer
    5. Return with reconstruction metadata
    
    PRIVACY GUARANTEES:
    - Images are strategically protected before LLM processing
    - No image storage at any point
    - Reconstruction keys returned to client (not stored)
    - One-way flow - no double transit
    """
    import json
    
    try:
        # Read image (kept in memory only)
        image_data = await image.read()
        
        # Parse regions if provided
        try:
            sensitive_regions = json.loads(regions) if regions else []
        except json.JSONDecodeError:
            sensitive_regions = []
        
        # Step 1: Apply privacy strategy
        protected_data, metadata = privacy_processor.process_for_llm(
            image_data,
            strategy=strategy,
            regions=sensitive_regions
        )
        
        # Step 2: Get LLM adapter and process
        llm_adapter = get_adapter(adapter)
        llm_result = await llm_adapter.process(protected_data, prompt)
        
        # Step 3: Pass through reconstruction layer
        response = reconstruction_layer.prepare_response(
            llm_result,
            metadata,
            success=True
        )
        
        return response
        
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"Pieplone error (strategy={strategy}, adapter={adapter}): {type(e).__name__}: {e}")
        raise HTTPException(status_code=500, detail=f"Pipeline failed: {str(e)}")


@app.get("/api/pieplone/strategies")
async def list_strategies():
    """List available privacy strategies"""
    return {
        "strategies": {
            "smart": {
                "description": "Smart processing with color shift and region blur",
                "reversible": True,
                "recommended": True
            },
            "grid": {
                "description": "Split image into grid cells and shuffle positions",
                "reversible": True,
                "recommended": False
            },
            "channel": {
                "description": "Scramble RGB color channels",
                "reversible": True,
                "recommended": False
            },
            "noise": {
                "description": "Apply XOR noise mask to sensitive regions",
                "reversible": True,
                "recommended": False
            }
        }
    }


@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "version": "2.0", "storage": "none", "logging": "disabled"}


@app.get("/api/adapters")
async def list_adapters():
    """List available LLM adapters and their status"""
    adapters = {
        "mock": {"available": True, "description": "Local filter effects for testing"},
        "openai": {"available": bool(os.getenv("OPENAI_API_KEY")), "description": "OpenAI DALL-E"},
        "gemini": {"available": bool(os.getenv("GEMINI_API_KEY")), "description": "Google Gemini"},
        "stability": {"available": bool(os.getenv("STABILITY_API_KEY")), "description": "Stability AI"},
    }
    return adapters


# Serve static files (frontend)
frontend_path = os.path.join(os.path.dirname(__file__), "..")
app.mount("/", StaticFiles(directory=frontend_path, html=True), name="static")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
