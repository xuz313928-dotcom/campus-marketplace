import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import base64
import io
import pytest
from PIL import Image
from image_search import decode_image, local_image_path, read_catalog_image, ImageSearch, ImageSearchRequest, Candidate

def picture():
    output=io.BytesIO();Image.new('RGB',(40,30),(20,160,150)).save(output,format='PNG');return output.getvalue()

def test_valid_photo_is_decoded_and_invalid_input_is_rejected():
    assert decode_image(picture()).size==(40,30)
    with pytest.raises(ValueError):decode_image(b'not an image')
    with pytest.raises(ValueError):decode_image(b'x'*(8*1024*1024+1))

def test_catalog_reader_rejects_private_paths_and_arbitrary_network_targets():
    for value in ['/uploads/messages/private.jpg','/uploads/goods/../../secret.jpg','/etc/passwd']:
        with pytest.raises(ValueError):local_image_path(value)
    for value in ['http://127.0.0.1/secret','https://example.org/picture.jpg','https://images.unsplash.com:8443/image','https://user@images.unsplash.com/image']:
        with pytest.raises(ValueError):read_catalog_image(value)

def test_malformed_query_is_rejected_before_model_or_vector_access():
    engine=ImageSearch(None)
    with pytest.raises(ValueError):engine.search(ImageSearchRequest(image='not base64',candidates=[]))
    assert engine.model is None

def test_concurrent_image_search_has_explicit_busy_result():
    engine=ImageSearch(None);engine.lock.acquire()
    try:
        with pytest.raises(RuntimeError,match='稍后重试'):engine.search(ImageSearchRequest(image=base64.b64encode(picture()).decode(),candidates=[]))
    finally:engine.lock.release()
