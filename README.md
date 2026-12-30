# Try-On Studio
Needs Node 20.12+ and internet (MediaPipe loads from a CDN).

    npm install
    cp .env.example .env
    npm run server   # terminal 1
    npm run dev      # terminal 2, open http://localhost:5173

Camera access needs localhost or HTTPS.
The AI proxy sends {image, mask} (data URLs) and expects {image}. Adapt server/index.ts to your provider.
