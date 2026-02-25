.PHONY: run test

run:
	docker compose up --build

test:
	docker compose --env-file .env.test -f docker-compose.test.yml up -d --wait; \
	npm test; \
	docker compose --env-file .env.test -f docker-compose.test.yml down
