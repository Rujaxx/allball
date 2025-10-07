# Baller App Backend

## Set up
1. Clone the repository with git clone command.
2. Copy `.env.example` file to `.env`.
3. Run the `npm i` command if environment is `local`.

## Using with typescript

### For local development
We recommend using tsx for local development as it's faster than compiling after every change.

1. npm install --global tsx
2. npm run start:dev

OR

1. npm run build
2. npm run start

### With Docker

1. Install docker https://docs.docker.com/engine/install/
2. docker build -t <name>:<version> .
3. docker run <name>:<version>

### Debugging Locally with VS Code

1. `npm run build:dev`
2. **Unix:** `npm run copy`
2. **Windows:** `npm run copy:windows`
3. Copy `.env` file into `/dist` directory
4. Use **Run and Debug** button on a file in `/dist` folder

## Documentation

Check API documentation on `http://localhost:7475/api-docs`

