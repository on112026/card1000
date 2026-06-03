FROM node:18-bullseye-slim AS builder

WORKDIR /app/

# Копируем исходники как в корне проекта
COPY game-engine ./game-engine/
COPY backend ./backend/

# Собираем game-engine (чтобы получить JS файлы)
WORKDIR /app/game-engine
RUN --mount=type=cache,target=/root/.npm \
    npm ci --prefer-offline --no-audit && npm run build

# Заменяем папку src на копию dist, чтобы импорты вида .../src/...js работали
RUN rm -rf src && cp -r dist src/

# Переходим к бэкенду
WORKDIR /app/backend/

# Устанавливаем зависимости бэкенда
RUN --mount=type=cache,target=/root/.npm \
    npm ci --prefer-offline --no-audit

# Собираем бэкенд
RUN npm run build

# Генерируем Prisma клиент
RUN npx prisma generate

# Удаляем dev-зависимости
RUN npm prune --omit=dev

FROM node:18-bullseye-slim

# Устанавливаем системные зависимости для Prisma
RUN apt-get update && apt-get install -y libssl1.1 ca-certificates && rm -rf /var/lib/apt/lists/*

# Рабочая директория - корень, чтобы импорты вида ../../../game-engine/... работали
WORKDIR /app/

# Копируем билд бэкенда (dist и node_modules должны быть внутри backend/)
COPY --from=builder /app/backend/ ./backend/

# Копируем game-engine в корень (нужен для работы приложения)
COPY --from=builder /app/game-engine ./game-engine/

# Создаем скрипт запуска с миграциями
RUN echo '#!/bin/sh\ncd /app/backend\necho "Running Prisma migrations..."\nnpx prisma migrate deploy\necho "Starting backend..."\nnode dist/main.js' > /app/start.sh && chmod +x /app/start.sh

EXPOSE 3001

CMD ["/app/start.sh"]