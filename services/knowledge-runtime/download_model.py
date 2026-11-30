"""Install only the pinned official ONNX revision. No model execution occurs here."""
import hashlib
import json
import os
from pathlib import Path
import urllib.request

REVISION = '46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59'
REPOSITORY = 'Qdrant/bge-small-zh-v1.5'
FILES = ('config.json', 'model_optimized.onnx', 'ort_config.json', 'special_tokens_map.json',
         'tokenizer.json', 'tokenizer_config.json', 'vocab.txt')
ROOT = Path(__file__).resolve().parent / 'models' / 'bge-small-zh-v1.5'


def download():
    ROOT.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(f'https://huggingface.co/api/models/{REPOSITORY}/tree/{REVISION}?recursive=true', timeout=60) as response:
        entries = {entry['path']: entry for entry in json.load(response)}
    manifest = {'repository': REPOSITORY, 'revision': REVISION, 'files': {}}
    for name in FILES:
        entry = entries[name]
        expected_hash = entry.get('lfs', {}).get('oid')
        target = ROOT / name
        if target.exists() and target.stat().st_size == entry['size']:
            digest = hashlib.sha256(target.read_bytes()).hexdigest()
            if expected_hash and digest == expected_hash:
                manifest['files'][name] = digest
                continue
        request = urllib.request.Request(f'https://huggingface.co/{REPOSITORY}/resolve/{REVISION}/{name}',
                                         headers={'User-Agent': 'campus-knowledge-model-installer'})
        digest = hashlib.sha256()
        temp = target.with_suffix(target.suffix + '.tmp')
        with urllib.request.urlopen(request, timeout=120) as response, temp.open('wb') as output:
            while block := response.read(1024 * 1024):
                output.write(block)
                digest.update(block)
        if temp.stat().st_size != entry['size'] or expected_hash and digest.hexdigest() != expected_hash:
            raise RuntimeError('Model file integrity verification failed: ' + name)
        if name.endswith('.json'):
            json.loads(temp.read_text(encoding='utf-8'))
        os.replace(temp, target)
        manifest['files'][name] = digest.hexdigest()
        print('Verified official model file: ' + name, flush=True)
    manifest_path = ROOT / 'manifest.json'
    temp = manifest_path.with_suffix('.json.tmp')
    temp.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    json.loads(temp.read_text(encoding='utf-8'))
    os.replace(temp, manifest_path)
    print('Pinned offline model installed: ' + REVISION, flush=True)


if __name__ == '__main__':
    download()
