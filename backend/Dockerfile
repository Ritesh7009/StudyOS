FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.10.4 /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project && useradd -m studyos
COPY --chown=studyos app app
COPY --chown=studyos alembic alembic
COPY --chown=studyos alembic.ini .
ENV PATH="/srv/.venv/bin:$PATH"
USER studyos
EXPOSE 8000
CMD ["sh","-c","alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
