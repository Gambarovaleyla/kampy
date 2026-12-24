FROM php:8.3-cli
RUN apt-get update && apt-get install -y --no-install-recommends libjpeg62-turbo-dev libpng-dev \
    && docker-php-ext-configure gd --with-jpeg \
    && docker-php-ext-install pdo_mysql gd \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY src/backend/src ./src
COPY src/backend/lib ./lib
COPY src/backend/public ./public
COPY src/backend/bin ./bin
EXPOSE 8000
CMD ["php", "-S", "0.0.0.0:8000", "-t", "public", "public/index.php"]
