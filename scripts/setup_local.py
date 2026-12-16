"""Initialize local-only credentials once. Refuse to overwrite existing configuration."""
from pathlib import Path
from secrets import token_urlsafe

root = Path(__file__).resolve().parents[1]
for path in ("frontend/.env.local", "backend/.env"):
    if (root / path).exists():
        raise SystemExit("Existing configuration detected. No files changed. See docs/OPERATIONS.md.")
key = token_urlsafe(48)
for folder, filename in [('frontend','.env.local'),('backend','.env')]:
    config = (root / folder / '.env.example').read_text(encoding='utf-8')
    with (root / folder / filename).open('x',encoding='utf-8') as output:
        output.write(config.replace('INFERENCE_SECRET=','INFERENCE_SECRET='+key))
print("Initialized local scanner. Supabase and external providers remain unconfigured.")
