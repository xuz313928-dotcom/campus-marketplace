import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import (AuthorizedGeneration, Chunk, COLLECTION, DIMENSIONS, IndexRequest,
                 SearchRequest, create_app, generation_filter, point_id)


def test_generation_filter_pairs_documents_and_versions():
    allowed = [AuthorizedGeneration(documentId=1, generation='new'),
               AuthorizedGeneration(documentId=2, generation='old')]
    result = generation_filter(allowed)
    assert [[condition.match.value for condition in branch.must] for branch in result.should] == [[1, 'new'], [2, 'old']]


def test_point_identity_is_idempotent_and_scoped():
    first = point_id(1, 'v1', 0)
    assert first == point_id(1, 'v1', 0)
    assert len({first, point_id(2, 'v1', 0), point_id(1, 'v2', 0), point_id(1, 'v1', 1)}) == 4


@pytest.mark.parametrize('body', [
    {'documentId': True, 'generation': 'v1', 'chunks': [{'chunkNo': 0, 'text': '正文'}]},
    {'documentId': 1, 'generation': '../unsafe', 'chunks': [{'chunkNo': 0, 'text': '正文'}]},
    {'documentId': 1, 'generation': 'v1', 'chunks': []},
    {'documentId': 1, 'generation': 'v1', 'chunks': [{'chunkNo': 0, 'text': '正文'}] * 2001},
    {'documentId': 1, 'generation': 'v1', 'chunks': [{'chunkNo': 0, 'text': '正文'}, {'chunkNo': 0, 'text': '重复编号'}]},
    {'documentId': 1, 'generation': 'v1', 'chunks': [{'chunkNo': 0, 'text': '字' * 801}]},
    {'documentId': 1, 'generation': 'v1', 'chunks': [{'chunkNo': 0, 'text': '  '}]},
])
def test_index_rejects_invalid_or_unbounded_requests(body):
    with pytest.raises(ValidationError):
        IndexRequest.model_validate(body)


def test_authentication_and_empty_authorization_fail_closed(monkeypatch):
    token = 'test-only-local-token-' * 3
    monkeypatch.setenv('KNOWLEDGE_RUNTIME_TOKEN', token)
    client = TestClient(create_app())
    assert client.get('/health').status_code == 401
    assert client.get('/health', headers={'X-Knowledge-Token': 'wrong'}).status_code == 401
    headers = {'X-Knowledge-Token': token}
    assert client.get('/health', headers=headers).json()['ready'] is False
    body = {'question': '如何确认收货', 'limit': 5, 'generations': []}
    response = client.post('/search', json=body, headers=headers)
    assert response.status_code == 200
    assert response.json()['hits'] == []
    assert client.post('/search', json={**body, 'limit': 51}, headers=headers).status_code == 422
    assert client.post('/search', json={'question': '问题', 'limit': 1}, headers=headers).status_code == 422


@pytest.mark.skipif(os.environ.get('KNOWLEDGE_INTEGRATION') != '1', reason='Requires the managed native Qdrant and offline runtime')
def test_real_native_qdrant_and_chinese_model_retrieval():
    import httpx
    import uuid
    from qdrant_client import QdrantClient, models
    project = Path(__file__).resolve().parents[3]
    entries = [line.split('=', 1)[1].strip() for line in (project / 'backend/.env').read_text(encoding='utf-8').splitlines()
               if line.startswith('KNOWLEDGE_RUNTIME_TOKEN=')]
    assert len(entries) == 1
    generation = 'runtime-verification-' + uuid.uuid4().hex
    own, other = 9000000000000001, 9000000000000002
    token = entries[0]
    headers = {'X-Knowledge-Token': token}
    qdrant = QdrantClient(url='http://127.0.0.1:6333', api_key=token)
    point_ids = [point_id(own, generation, 0), point_id(own, generation, 1), point_id(other, generation, 0)]
    try:
        with httpx.Client(base_url='http://127.0.0.1:8230', headers=headers, timeout=120, trust_env=False) as client:
            health = client.get('/health').raise_for_status().json()
            assert health['ready'] and health['engine'] == 'QDRANT' and health['dimensions'] == DIMENSIONS
            body = {'documentId': own, 'generation': generation, 'chunks': [
                {'chunkNo': 0, 'text': '收到商品后先检查商品状态和约定是否一致，未收到商品时不要确认收货。'},
                {'chunkNo': 1, 'text': '商品发布后需要经过后台审核，通过后才可公开展示。'}]}
            for _ in range(2):
                result = client.post('/index', json=body).raise_for_status().json()
                assert result['indexedChunks'] == 2 and result['dimensions'] == 512
            client.post('/index', json={'documentId': other, 'generation': generation,
                'chunks': [{'chunkNo': 0, 'text': '我还没有拿到商品，可以确认收货吗'}]}).raise_for_status()
            query = {'question': '我还没有拿到商品，可以确认收货吗', 'limit': 1,
                     'generations': [{'documentId': own, 'generation': generation}]}
            hits = client.post('/search', json=query).raise_for_status().json()['hits']
            assert len(hits) == 1 and hits[0]['documentId'] == own and hits[0]['chunkNo'] == 0
            assert hits[0]['generation'] == generation and isinstance(hits[0]['score'], float)
            assert client.post('/search', json={**query, 'generations': []}).raise_for_status().json()['hits'] == []
            assert client.post('/search', json={**query, 'generations': [{'documentId': own, 'generation': 'unpublished'}]}).raise_for_status().json()['hits'] == []
            client.post('/index', json={**body, 'chunks': body['chunks'][:1]}).raise_for_status()
            count = qdrant.count(COLLECTION, count_filter=generation_filter([AuthorizedGeneration(documentId=own, generation=generation)]), exact=True).count
            assert count == 1
    finally:
        # Only deterministic IDs from this test invocation are removed; business points are untouched.
        qdrant.delete(COLLECTION, points_selector=models.PointIdsList(points=point_ids), wait=True)
        qdrant.close()
