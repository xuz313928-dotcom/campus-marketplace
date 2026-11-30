"""Local authenticated semantic retrieval. Business authorization remains in Spring Boot."""
import os

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['DO_NOT_TRACK'] = '1'

import hmac
import logging
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, StrictInt, StringConstraints, model_validator
from qdrant_client import QdrantClient, models

MODEL = 'BAAI/bge-small-zh-v1.5'
DIMENSIONS = 512
COLLECTION = 'campus_knowledge_bge_small_zh_v1'
REVISION = '46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59'
ROOT = Path(__file__).resolve().parent
Generation = Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,128}$')]
DocumentId = Annotated[StrictInt, Field(gt=0, le=9223372036854775807)]


class AuthorizedGeneration(BaseModel):
    documentId: DocumentId
    generation: Generation


class Chunk(BaseModel):
    chunkNo: Annotated[StrictInt, Field(ge=0, le=2000000)]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class IndexRequest(AuthorizedGeneration):
    chunks: list[Chunk] = Field(min_length=1, max_length=2000)

    @model_validator(mode='after')
    def unique_chunks(self):
        if len({item.chunkNo for item in self.chunks}) != len(self.chunks):
            raise ValueError('chunkNo must be unique')
        return self


class SearchRequest(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    limit: Annotated[StrictInt, Field(ge=1, le=50)] = 5
    generations: list[AuthorizedGeneration] = Field(max_length=2000)


def point_id(document_id: int, generation: str, chunk_no: int) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f'campus-knowledge:{document_id}:{generation}:{chunk_no}'))


def generation_filter(generations: list[AuthorizedGeneration]) -> models.Filter:
    # One OR branch per authorized (document, generation) pair prevents cross-pair leakage.
    return models.Filter(should=[models.Filter(must=[
        models.FieldCondition(key='documentId', match=models.MatchValue(value=item.documentId)),
        models.FieldCondition(key='generation', match=models.MatchValue(value=item.generation)),
    ]) for item in generations])


class Runtime:
    def __init__(self, token: str):
        from fastembed import TextEmbedding
        model_path = ROOT / 'models' / 'bge-small-zh-v1.5'
        if not (model_path / 'model_optimized.onnx').is_file():
            raise RuntimeError('Pinned offline model is not installed')
        self._embedding_lock = threading.Lock()
        self.embedding = TextEmbedding(model_name=MODEL, specific_model_path=str(model_path),
                                       local_files_only=True, threads=2, providers=['CPUExecutionProvider'])
        self.client = QdrantClient(url='http://127.0.0.1:6333', api_key=token, timeout=30)
        if not self.client.collection_exists(COLLECTION):
            self.client.create_collection(COLLECTION, vectors_config=models.VectorParams(
                size=DIMENSIONS, distance=models.Distance.COSINE))
        info = self.client.get_collection(COLLECTION)
        vectors = info.config.params.vectors
        if not isinstance(vectors, models.VectorParams) or vectors.size != DIMENSIONS or vectors.distance != models.Distance.COSINE:
            raise RuntimeError('Existing collection has incompatible vector settings')
        for key, schema in [('documentId', models.PayloadSchemaType.INTEGER),
                            ('generation', models.PayloadSchemaType.KEYWORD),
                            ('chunkNo', models.PayloadSchemaType.INTEGER)]:
            self.client.create_payload_index(COLLECTION, key, field_schema=schema, wait=True)

    def close(self):
        self.client.close()

    def count(self):
        return self.client.count(COLLECTION, exact=True).count

    def index(self, body: IndexRequest):
        for offset in range(0, len(body.chunks), 32):
            batch = body.chunks[offset:offset + 32]
            with self._embedding_lock:
                vectors = list(self.embedding.passage_embed([item.text for item in batch], batch_size=32))
            points = [models.PointStruct(id=point_id(body.documentId, body.generation, item.chunkNo),
                vector=vector.tolist(), payload={'documentId': body.documentId, 'generation': body.generation,
                                                 'chunkNo': item.chunkNo}) for item, vector in zip(batch, vectors, strict=True)]
            self.client.upsert(COLLECTION, points=points, wait=True)
        # Retried generations cannot retain chunks removed from the submitted complete document.
        self.client.delete(COLLECTION, points_selector=models.FilterSelector(filter=models.Filter(
            must=generation_filter([body]).should[0].must,
            must_not=[models.FieldCondition(key='chunkNo', match=models.MatchAny(any=[item.chunkNo for item in body.chunks]))]
        )), wait=True)
        return {'indexedChunks': len(body.chunks), 'model': MODEL, 'dimensions': DIMENSIONS}

    def search(self, body: SearchRequest):
        if not body.generations:
            return {'hits': [], 'model': MODEL, 'dimensions': DIMENSIONS}
        with self._embedding_lock:
            vector = next(iter(self.embedding.query_embed(body.question, batch_size=1))).tolist()
        found = self.client.query_points(COLLECTION, query=vector,
            query_filter=generation_filter(body.generations), limit=body.limit,
            with_payload=['documentId', 'generation', 'chunkNo'], with_vectors=False).points
        return {'hits': [{'documentId': point.payload['documentId'], 'generation': point.payload['generation'],
                          'chunkNo': point.payload['chunkNo'], 'score': point.score} for point in found],
                'model': MODEL, 'dimensions': DIMENSIONS}


def create_app():
    token = os.environ.get('KNOWLEDGE_RUNTIME_TOKEN', '')
    if len(token) < 32:
        raise RuntimeError('KNOWLEDGE_RUNTIME_TOKEN must be configured')

    @asynccontextmanager
    async def lifespan(app):
        app.state.runtime = None
        try:
            app.state.runtime = Runtime(token)
        except Exception as error:
            logging.getLogger('knowledge').error('Knowledge initialization failed (%s)', type(error).__name__)
        yield
        if app.state.runtime:
            app.state.runtime.close()

    def authorize(x_knowledge_token: Annotated[str | None, Header()] = None):
        if not x_knowledge_token or not hmac.compare_digest(x_knowledge_token, token):
            raise HTTPException(status_code=401, detail='Unauthorized')

    app = FastAPI(title='Campus local knowledge runtime', lifespan=lifespan,
                  dependencies=[Depends(authorize)], docs_url=None, redoc_url=None, openapi_url=None)

    def runtime():
        engine = getattr(app.state, 'runtime', None)
        if not engine:
            raise HTTPException(status_code=503, detail='Local semantic runtime is unavailable')
        return engine

    from image_search import ImageSearch, ImageSearchRequest
    image_engine = None

    @app.post('/images/search')
    def search_images(body: ImageSearchRequest):
        nonlocal image_engine
        try:
            if image_engine is None:
                image_engine = ImageSearch(runtime().client)
            return image_engine.search(body)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error))
        except RuntimeError as error:
            raise HTTPException(status_code=503, detail=str(error))

    @app.get('/health')
    def health():
        try:
            count = runtime().count()
            return {'ready': True, 'engine': 'QDRANT', 'model': MODEL, 'dimensions': DIMENSIONS,
                    'collection': COLLECTION, 'pointCount': count, 'message': 'Local CPU semantic retrieval is ready'}
        except Exception:
            return {'ready': False, 'engine': 'QDRANT', 'model': MODEL, 'dimensions': DIMENSIONS,
                    'collection': COLLECTION, 'pointCount': 0, 'message': 'Local semantic runtime is unavailable'}

    @app.post('/index')
    def index(body: IndexRequest):
        try:
            return runtime().index(body)
        except HTTPException:
            raise
        except Exception as error:
            logging.getLogger('knowledge').error('Index operation failed (%s)', type(error).__name__)
            raise HTTPException(status_code=503, detail='Local indexing failed; generation must not be published') from None

    @app.post('/search')
    def search(body: SearchRequest):
        if not body.generations:
            return {'hits': [], 'model': MODEL, 'dimensions': DIMENSIONS}
        try:
            return runtime().search(body)
        except HTTPException:
            raise
        except Exception as error:
            logging.getLogger('knowledge').error('Search operation failed (%s)', type(error).__name__)
            raise HTTPException(status_code=503, detail='Local semantic retrieval failed') from None

    return app
