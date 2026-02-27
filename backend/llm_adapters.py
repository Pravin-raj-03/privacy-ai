"""
LLM Adapters for Privacy-AI
Pluggable adapters for different AI image generation services
"""

import os
import io
import asyncio
from abc import ABC, abstractmethod
from PIL import Image, ImageFilter, ImageEnhance
import httpx


class BaseLLMAdapter(ABC):
    """Base class for LLM adapters"""
    
    @abstractmethod
    async def process(self, image_data: bytes, prompt: str) -> bytes:
        """
        Process an image segment through the LLM.
        
        Args:
            image_data: Raw image bytes
            prompt: Text prompt for transformation
            
        Returns:
            Processed image bytes
        """
        pass
    
    def estimate_tokens(self, image_data: bytes) -> int:
        """Estimate token usage for the image"""
        # Rough estimation based on image size
        # Most APIs use ~85 tokens per 512x512 tile
        return max(85, len(image_data) // 1000)


class MockAdapter(BaseLLMAdapter):
    """
    Mock adapter for testing without API calls.
    Applies local image filters to simulate processing.
    """
    
    async def process(self, image_data: bytes, prompt: str) -> bytes:
        # Simulate network delay
        await asyncio.sleep(0.2)
        
        # Load image
        img = Image.open(io.BytesIO(image_data))
        
        # Apply effects based on prompt keywords
        prompt_lower = prompt.lower()
        
        if 'watercolor' in prompt_lower or 'paint' in prompt_lower:
            img = self._apply_watercolor(img)
        elif 'sketch' in prompt_lower or 'pencil' in prompt_lower:
            img = self._apply_sketch(img)
        elif 'vintage' in prompt_lower or 'sepia' in prompt_lower:
            img = self._apply_sepia(img)
        elif 'blur' in prompt_lower or 'dreamy' in prompt_lower:
            img = self._apply_blur(img)
        else:
            # Default: artistic enhancement
            img = self._apply_artistic(img)
        
        # Convert back to bytes
        output = io.BytesIO()
        img.save(output, format='JPEG', quality=85)
        return output.getvalue()
    
    def _apply_watercolor(self, img: Image.Image) -> Image.Image:
        img = img.filter(ImageFilter.SMOOTH_MORE)
        img = img.filter(ImageFilter.EDGE_ENHANCE)
        enhancer = ImageEnhance.Color(img)
        return enhancer.enhance(1.3)
    
    def _apply_sketch(self, img: Image.Image) -> Image.Image:
        img = img.convert('L').convert('RGB')
        img = img.filter(ImageFilter.FIND_EDGES)
        return img
    
    def _apply_sepia(self, img: Image.Image) -> Image.Image:
        img = img.convert('RGB')
        pixels = img.load()
        for i in range(img.width):
            for j in range(img.height):
                r, g, b = pixels[i, j]
                tr = int(0.393 * r + 0.769 * g + 0.189 * b)
                tg = int(0.349 * r + 0.686 * g + 0.168 * b)
                tb = int(0.272 * r + 0.534 * g + 0.131 * b)
                pixels[i, j] = (min(255, tr), min(255, tg), min(255, tb))
        return img
    
    def _apply_blur(self, img: Image.Image) -> Image.Image:
        return img.filter(ImageFilter.GaussianBlur(2))
    
    def _apply_artistic(self, img: Image.Image) -> Image.Image:
        enhancer = ImageEnhance.Contrast(img)
        img = enhancer.enhance(1.2)
        enhancer = ImageEnhance.Color(img)
        img = enhancer.enhance(1.1)
        return img.filter(ImageFilter.SMOOTH)


class OpenAIAdapter(BaseLLMAdapter):
    """OpenAI DALL-E adapter"""
    
    def __init__(self):
        self.api_key = os.getenv("OPENAI_API_KEY")
        if not self.api_key:
            raise ValueError("OPENAI_API_KEY not set")
        self.base_url = "https://api.openai.com/v1"
    
    async def process(self, image_data: bytes, prompt: str) -> bytes:
        async with httpx.AsyncClient() as client:
            # Create image edit request
            response = await client.post(
                f"{self.base_url}/images/edits",
                headers={"Authorization": f"Bearer {self.api_key}"},
                files={"image": ("segment.png", image_data, "image/png")},
                data={
                    "prompt": prompt,
                    "n": 1,
                    "size": "256x256",
                    "response_format": "b64_json"
                },
                timeout=60.0
            )
            
            if response.status_code != 200:
                raise ValueError(f"OpenAI API error: {response.text}")
            
            result = response.json()
            import base64
            image_b64 = result["data"][0]["b64_json"]
            return base64.b64decode(image_b64)


class GeminiAdapter(BaseLLMAdapter):
    """Google Gemini adapter using google-genai SDK"""
    
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY")
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY not set")
        
        # Configure the new SDK
        from google import genai
        self.client = genai.Client(api_key=self.api_key)
    
    async def process(self, image_data: bytes, prompt: str) -> bytes:
        """
        Process image using Gemini's multimodal capabilities.
        Uses gemini-2.0-flash-exp for image understanding and generation.
        """
        # Run in executor since the SDK is synchronous
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None, 
            self._process_sync, 
            image_data, 
            prompt
        )
        return result
    
    def _process_sync(self, image_data: bytes, prompt: str) -> bytes:
        """Synchronous processing using Gemini image generation models"""
        from google.genai import types
        
        try:
            # Load and prepare the image
            img = Image.open(io.BytesIO(image_data))
            
            # Convert to PNG bytes
            img_bytes_io = io.BytesIO()
            img.save(img_bytes_io, format='PNG')
            img_bytes = img_bytes_io.getvalue()
            
            # Try gemini-2.5-flash-image (newer, might have separate quota)
            print(f"Using gemini-2.5-flash-image with prompt: {prompt}")
            
            response = self.client.models.generate_content(
                model='gemini-2.5-flash-image',
                contents=[
                    types.Part.from_bytes(data=img_bytes, mime_type='image/png'),
                    f"Edit this image: {prompt}. Return the modified image."
                ],
                config=types.GenerateContentConfig(
                    response_modalities=['IMAGE', 'TEXT']
                )
            )
            
            # Extract image from response
            if response.candidates and response.candidates[0].content.parts:
                for part in response.candidates[0].content.parts:
                    if hasattr(part, 'inline_data') and part.inline_data:
                        if hasattr(part.inline_data, 'mime_type'):
                            if part.inline_data.mime_type and part.inline_data.mime_type.startswith('image/'):
                                print(f"✅ Got image from Gemini 2.5 Flash Image!")
                                return part.inline_data.data
            
            # No image, try the experimental model
            print("Trying gemini-2.0-flash-exp-image-generation as fallback...")
            return self._try_exp_model(img_bytes, prompt)
            
        except Exception as e:
            error_str = str(e)
            if 'RESOURCE_EXHAUSTED' in error_str:
                print(f"⚠️ Rate limited on gemini-2.5-flash-image, trying fallback...")
                try:
                    return self._try_exp_model(img_bytes, prompt)
                except:
                    pass
            print(f"Gemini API error: {e}")
            return self._apply_fallback(image_data, prompt)
    
    def _try_exp_model(self, img_bytes: bytes, prompt: str) -> bytes:
        """Try using gemini-2.0-flash-exp-image-generation"""
        from google.genai import types
        
        response = self.client.models.generate_content(
            model='gemini-2.0-flash-exp-image-generation',
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type='image/png'),
                f"Edit this image: {prompt}. Return the modified image."
            ],
            config=types.GenerateContentConfig(
                response_modalities=['IMAGE', 'TEXT']
            )
        )
        
        # Extract image from response
        if response.candidates and response.candidates[0].content.parts:
            for part in response.candidates[0].content.parts:
                if hasattr(part, 'inline_data') and part.inline_data:
                    if hasattr(part.inline_data, 'mime_type'):
                        if part.inline_data.mime_type and part.inline_data.mime_type.startswith('image/'):
                            print(f"✅ Got image from exp model!")
                            return part.inline_data.data
        
        raise ValueError("No image in response")
    
    def _apply_fallback(self, image_data: bytes, prompt: str) -> bytes:
        """Fallback to local processing if API fails"""
        img = Image.open(io.BytesIO(image_data))
        
        # Apply effects based on prompt keywords
        prompt_lower = prompt.lower()
        
        if 'glass' in prompt_lower or 'sunglass' in prompt_lower or 'cool' in prompt_lower:
            # Apply a blue tint and darken for "cooling glass" effect
            img = img.convert('RGB')
            enhancer = ImageEnhance.Color(img)
            img = enhancer.enhance(1.3)
            enhancer = ImageEnhance.Brightness(img)
            img = enhancer.enhance(0.85)
            enhancer = ImageEnhance.Contrast(img)
            img = enhancer.enhance(1.2)
        elif 'sepia' in prompt_lower or 'vintage' in prompt_lower:
            img = self._apply_sepia_filter(img)
        elif 'bright' in prompt_lower:
            enhancer = ImageEnhance.Brightness(img)
            img = enhancer.enhance(1.3)
        else:
            # Default artistic enhancement
            enhancer = ImageEnhance.Color(img)
            img = enhancer.enhance(1.15)
            enhancer = ImageEnhance.Contrast(img)
            img = enhancer.enhance(1.1)
        
        output = io.BytesIO()
        img.save(output, format='JPEG', quality=85)
        return output.getvalue()
    
    def _apply_sepia_filter(self, img: Image.Image) -> Image.Image:
        """Apply sepia tone filter"""
        img = img.convert('RGB')
        pixels = img.load()
        for i in range(img.width):
            for j in range(img.height):
                r, g, b = pixels[i, j]
                tr = int(0.393 * r + 0.769 * g + 0.189 * b)
                tg = int(0.349 * r + 0.686 * g + 0.168 * b)
                tb = int(0.272 * r + 0.534 * g + 0.131 * b)
                pixels[i, j] = (min(255, tr), min(255, tg), min(255, tb))
        return img


class StabilityAdapter(BaseLLMAdapter):
    """Stability AI adapter"""
    
    def __init__(self):
        self.api_key = os.getenv("STABILITY_API_KEY")
        if not self.api_key:
            raise ValueError("STABILITY_API_KEY not set")
        self.base_url = "https://api.stability.ai/v1"
    
    async def process(self, image_data: bytes, prompt: str) -> bytes:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{self.base_url}/generation/stable-diffusion-xl-1024-v1-0/image-to-image",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Accept": "image/png"
                },
                files={"init_image": ("segment.png", image_data, "image/png")},
                data={
                    "text_prompts[0][text]": prompt,
                    "text_prompts[0][weight]": 1,
                    "init_image_mode": "IMAGE_STRENGTH",
                    "image_strength": 0.35,
                    "cfg_scale": 7,
                    "samples": 1,
                    "steps": 30
                },
                timeout=120.0
            )
            
            if response.status_code != 200:
                raise ValueError(f"Stability API error: {response.text}")
            
            return response.content


# Adapter registry
_adapters = {
    "mock": MockAdapter,
    "openai": OpenAIAdapter,
    "gemini": GeminiAdapter,
    "stability": StabilityAdapter,
}


def get_adapter(name: str) -> BaseLLMAdapter:
    """Get an adapter instance by name"""
    if name not in _adapters:
        raise ValueError(f"Unknown adapter: {name}")
    
    return _adapters[name]()
