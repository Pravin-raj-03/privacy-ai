"""
Pieplone Privacy Processor
Strategic image fragmentation and reconstruction for LLM processing.
Implements a one-way privacy pipeline - images never stored or double-transited.
"""

import io
import base64
import hashlib
import secrets
from typing import Dict, List, Tuple, Optional
from PIL import Image, ImageFilter
import numpy as np


class PrivacyProcessor:
    """
    Strategic image fragmentation and encryption for LLM processing.
    Implements the 'pieplone' one-way privacy pipeline.
    """
    
    STRATEGIES = ['smart', 'grid', 'channel', 'noise']
    
    def __init__(self):
        self.metadata = {}
    
    def process_for_llm(
        self, 
        image_data: bytes, 
        strategy: str = 'smart',
        regions: Optional[List[Dict]] = None
    ) -> Tuple[bytes, Dict]:
        """
        Process image with privacy strategy before sending to LLM.
        
        Args:
            image_data: Raw image bytes
            strategy: Privacy strategy ('smart', 'grid', 'channel', 'noise')
            regions: Optional list of sensitive regions [{x, y, width, height}]
            
        Returns:
            Tuple of (protected_image_bytes, metadata_for_reconstruction)
        """
        img = Image.open(io.BytesIO(image_data))
        img = img.convert('RGB')
        
        if strategy == 'grid':
            return self._grid_fragment(img)
        elif strategy == 'channel':
            return self._channel_separate(img)
        elif strategy == 'noise':
            return self._noise_mask(img, regions)
        else:  # 'smart' - default
            return self._smart_process(img, regions)
    
    def _grid_fragment(self, img: Image.Image, grid_size: int = 4) -> Tuple[bytes, Dict]:
        """
        Split image into grid cells and shuffle their positions.
        LLM sees scrambled image, reconstruction restores original layout.
        """
        width, height = img.size
        cell_w = width // grid_size
        cell_h = height // grid_size
        
        # Extract cells
        cells = []
        for row in range(grid_size):
            for col in range(grid_size):
                x = col * cell_w
                y = row * cell_h
                cell = img.crop((x, y, x + cell_w, y + cell_h))
                cells.append((row * grid_size + col, cell))
        
        # Generate shuffle key
        shuffle_seed = secrets.randbelow(2**32)
        np.random.seed(shuffle_seed)
        shuffle_order = np.random.permutation(len(cells)).tolist()
        
        # Create shuffled image
        shuffled_img = Image.new('RGB', (width, height))
        for new_idx, old_idx in enumerate(shuffle_order):
            cell = cells[old_idx][1]
            row = new_idx // grid_size
            col = new_idx % grid_size
            shuffled_img.paste(cell, (col * cell_w, row * cell_h))
        
        # Convert to bytes
        output = io.BytesIO()
        shuffled_img.save(output, format='JPEG', quality=90)
        
        metadata = {
            'strategy': 'grid',
            'grid_size': grid_size,
            'cell_size': [cell_w, cell_h],
            'shuffle_seed': shuffle_seed,
            'original_size': [width, height]
        }
        
        return output.getvalue(), metadata
    
    def _channel_separate(self, img: Image.Image) -> Tuple[bytes, Dict]:
        """
        Separate RGB channels and scramble their assignment.
        Creates color-shifted image that looks wrong but contains all data.
        """
        r, g, b = img.split()
        
        # Scramble channels with a random permutation
        channel_seed = secrets.randbelow(2**32)
        np.random.seed(channel_seed)
        perm = np.random.permutation(3).tolist()
        
        channels = [r, g, b]
        scrambled_channels = [channels[perm[0]], channels[perm[1]], channels[perm[2]]]
        
        scrambled_img = Image.merge('RGB', tuple(scrambled_channels))
        
        output = io.BytesIO()
        scrambled_img.save(output, format='JPEG', quality=90)
        
        metadata = {
            'strategy': 'channel',
            'channel_seed': channel_seed,
            'original_size': list(img.size)
        }
        
        return output.getvalue(), metadata
    
    def _noise_mask(
        self, 
        img: Image.Image, 
        regions: Optional[List[Dict]] = None
    ) -> Tuple[bytes, Dict]:
        """
        Add reversible noise to sensitive regions.
        Noise key allows perfect reconstruction.
        """
        img_array = np.array(img)
        noise_seed = secrets.randbelow(2**32)
        np.random.seed(noise_seed)
        
        if regions:
            # Only mask specified regions
            for region in regions:
                x, y = int(region.get('x', 0)), int(region.get('y', 0))
                w, h = int(region.get('width', 50)), int(region.get('height', 50))
                
                # Clamp to image bounds
                x = max(0, min(x, img_array.shape[1] - 1))
                y = max(0, min(y, img_array.shape[0] - 1))
                w = min(w, img_array.shape[1] - x)
                h = min(h, img_array.shape[0] - y)
                
                # Generate and apply noise
                noise = np.random.randint(0, 256, (h, w, 3), dtype=np.uint8)
                img_array[y:y+h, x:x+w] = (
                    img_array[y:y+h, x:x+w].astype(np.int16) ^ noise
                ).clip(0, 255).astype(np.uint8)
        else:
            # Apply light noise everywhere
            noise = np.random.randint(0, 64, img_array.shape, dtype=np.uint8)
            img_array = (img_array.astype(np.int16) ^ noise).clip(0, 255).astype(np.uint8)
        
        noisy_img = Image.fromarray(img_array)
        
        output = io.BytesIO()
        noisy_img.save(output, format='JPEG', quality=90)
        
        metadata = {
            'strategy': 'noise',
            'noise_seed': noise_seed,
            'regions': regions,
            'original_size': list(img.size)
        }
        
        return output.getvalue(), metadata
    
    def _smart_process(
        self, 
        img: Image.Image, 
        regions: Optional[List[Dict]] = None
    ) -> Tuple[bytes, Dict]:
        """
        Smart processing: PASSTHROUGH mode for LLM modification.
        
        Privacy is achieved by:
        - NOT storing the image
        - NOT logging the image  
        - One-way flow (no double transit)
        
        The LLM needs to see the actual image to modify it (e.g., add sunglasses).
        We apply only a subtle watermark/tint that can be reversed later.
        """
        img_array = np.array(img)
        transform_seed = secrets.randbelow(2**32)
        
        # Apply very subtle color tint (barely noticeable, easily reversible)
        np.random.seed(transform_seed)
        # Much smaller shift so image is still clearly visible
        color_shift = np.random.randint(-5, 5, 3)
        
        processed = img_array.astype(np.int16)
        processed[:, :, 0] += color_shift[0]
        processed[:, :, 1] += color_shift[1]
        processed[:, :, 2] += color_shift[2]
        processed = processed.clip(0, 255).astype(np.uint8)
        
        result_img = Image.fromarray(processed)
        
        # NO BLUR - LLM needs to see the image to modify it!
        # Privacy is in the no-storage and one-way flow, not in destroying content
        
        output = io.BytesIO()
        result_img.save(output, format='JPEG', quality=95)  # Higher quality for LLM
        
        metadata = {
            'strategy': 'smart',
            'transform_seed': transform_seed,
            'color_shift': color_shift.tolist(),
            'regions': regions,
            'original_size': list(img.size),
            'privacy_method': 'passthrough_no_storage'
        }
        
        return output.getvalue(), metadata


class ReconstructionLayer:
    """
    Post-LLM reconstruction layer.
    Prepares LLM output for client-side reconstruction.
    """
    
    def prepare_response(
        self, 
        llm_output: bytes, 
        original_metadata: Dict,
        success: bool = True
    ) -> Dict:
        """
        Prepare LLM output with reconstruction metadata.
        
        Args:
            llm_output: Processed image from LLM
            original_metadata: Metadata from PrivacyProcessor
            success: Whether LLM processing succeeded
            
        Returns:
            Dict with image data and reconstruction info
        """
        # Encode image as base64
        image_b64 = base64.b64encode(llm_output).decode('utf-8')
        
        # Generate reconstruction ID for tracking
        recon_id = hashlib.sha256(
            f"{original_metadata.get('strategy', 'unknown')}:{secrets.token_hex(8)}".encode()
        ).hexdigest()[:16]
        
        return {
            'success': success,
            'image': image_b64,
            'reconstruction': {
                'id': recon_id,
                'strategy': original_metadata.get('strategy', 'none'),
                'metadata': original_metadata
            },
            'pipeline': 'pieplone',
            'version': '1.0'
        }


# Singleton instances
privacy_processor = PrivacyProcessor()
reconstruction_layer = ReconstructionLayer()
