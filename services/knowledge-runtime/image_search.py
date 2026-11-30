"""Local CLIP retrieval over approved goods supplied by the business backend."""
import base64
import io
import threading
import urllib.request
import urllib.parse
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, StrictInt
from qdrant_client import models

ROOT = Path(__file__).resolve().parent
MODEL = 'Qdrant/clip-ViT-B-32-vision'
COLLECTION = 'campus_goods_images_clip_v1'
MAX_BYTES = 8 * 1024 * 1024
UPLOADS = (ROOT.parent.parent / 'backend' / 'uploads').resolve()
Image.MAX_IMAGE_PIXELS = 20_000_000

class Candidate(BaseModel):
    id: StrictInt = Field(gt=0)
    image: str = Field(max_length=2048)

class ImageSearchRequest(BaseModel):
    image: str = Field(min_length=1, max_length=12_000_000)
    candidates: list[Candidate] = Field(max_length=500)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def decode_image(data):
    if not data or len(data) > MAX_BYTES:
        raise ValueError('图片不能超过 8MB')
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in ('JPEG', 'PNG', 'WEBP') or image.width * image.height > 20_000_000:
                raise ValueError('请选择 JPG、PNG 或 WebP 图片，且不超过 2000 万像素')
            image.load()
            result = ImageOps.exif_transpose(image).convert('RGB')
            result.thumbnail((1024, 1024))
            return result
    except (Image.DecompressionBombError, Image.DecompressionBombWarning, OSError) as error:
        raise ValueError('图片损坏或尺寸过大，请重新选择') from error

def local_image_path(source):
    if source.startswith('/api/uploads/'):
        source = source[4:]
    if not source.startswith('/uploads/goods/'):
        raise ValueError('仅支持公开商品图片')
    result = (UPLOADS / source[len('/uploads/'):]).resolve()
    if not result.is_relative_to(UPLOADS / 'goods'):
        raise ValueError('无效图片路径')
    return result

def source_key(source):
    if source.startswith('/'):
        path = local_image_path(source)
        stat = path.stat()
        source += f':{stat.st_mtime_ns}:{stat.st_size}'
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'campus-goods-clip:' + source))

def read_catalog_image(source):
    if source.startswith('/'):
        with local_image_path(source).open('rb') as stream:
            return decode_image(stream.read(MAX_BYTES + 1))
    url = urllib.parse.urlsplit(source)
    # Existing imported catalog photos use this public CDN. No arbitrary URL or redirect fetching.
    if url.scheme != 'https' or url.hostname != 'images.unsplash.com' or url.port not in (None, 443) or url.username or url.password:
        raise ValueError('商品图片来源不支持')
    opener = urllib.request.build_opener(NoRedirect)
    with opener.open(urllib.request.Request(source, headers={'User-Agent': 'CampusImageSearch/1.0'}), timeout=8) as stream:
        return decode_image(stream.read(MAX_BYTES + 1))

class ImageSearch:
    def __init__(self, client):
        self.client = client
        self.lock = threading.Lock()
        self.model = None

    def initialize(self):
        if self.model is not None:
            return
        from fastembed import ImageEmbedding
        path = ROOT / 'models' / 'clip-ViT-B-32-vision'
        if not (path / 'model.onnx').is_file():
            raise RuntimeError('图片检索模型尚未安装')
        if not self.client.collection_exists(COLLECTION):
            self.client.create_collection(COLLECTION, vectors_config=models.VectorParams(size=512, distance=models.Distance.COSINE))
        self.model = ImageEmbedding(model_name=MODEL, specific_model_path=str(path), local_files_only=True,
                                    threads=2, providers=['CPUExecutionProvider'])

    def search(self, body):
        try:
            query = decode_image(base64.b64decode(body.image, validate=True))
        except (ValueError, OSError) as error:
            raise ValueError('图片无法识别，请选择有效的 JPG、PNG 或 WebP 图片（最大 8MB）') from error
        if not self.lock.acquire(blocking=False):
            raise RuntimeError('正在处理其他图片，请稍后重试')
        try:
            self.initialize()
            identities, sources = {}, {}
            for candidate in body.candidates:
                try:
                    key = source_key(candidate.image)
                    identities.setdefault(key, []).append(candidate.id)
                    sources[key] = candidate.image
                except (ValueError, OSError):
                    continue
            keys = list(identities)
            existing = set()
            for offset in range(0, len(keys), 128):
                existing.update(str(p.id) for p in self.client.retrieve(COLLECTION, keys[offset:offset+128], with_payload=False, with_vectors=False))
            missing = [key for key in keys if key not in existing]
            def fetch(key):
                try:
                    return key, read_catalog_image(sources[key])
                except Exception:
                    return key, None
            # Bound image memory: download and embed in small batches, retain only vectors.
            with ThreadPoolExecutor(max_workers=4) as executor:
                for offset in range(0, len(missing), 8):
                    downloaded = [(key, picture) for key, picture in executor.map(fetch, missing[offset:offset+8]) if picture is not None]
                    if downloaded:
                        vectors = list(self.model.embed([picture for _, picture in downloaded], batch_size=4))
                        self.client.upsert(COLLECTION, points=[models.PointStruct(id=key, vector=vector.tolist()) for (key,_),vector in zip(downloaded,vectors,strict=True)], wait=True)
                        existing.update(key for key,_ in downloaded)
            usable = [key for key in keys if key in existing]
            if not usable:
                return {'matches': [], 'searched': 0, 'skipped': len(body.candidates), 'model': MODEL}
            vector = next(iter(self.model.embed([query]))).tolist()
            found = self.client.query_points(COLLECTION, query=vector,
                query_filter=models.Filter(must=[models.HasIdCondition(has_id=usable)]),
                limit=24, score_threshold=0.60, with_payload=False).points
            matches = [{'id': item, 'score': hit.score} for hit in found for item in identities[str(hit.id)]][:24]
            searched = sum(len(identities[key]) for key in usable)
            return {'matches': matches, 'searched': searched, 'skipped': len(body.candidates)-searched, 'model': MODEL}
        finally:
            self.lock.release()
