# Library Book Suggestion System

A responsive multi-page book discovery web app with search, category filters, details, personalized recommendations, likes, favorites, user ratings, a simple login profile, dark/light mode, and a 3D library-style interface.

## Pages

- `index.html` - home page with featured books and a 3D library interface
- `search.html` - searchable catalogue with genre, author, and rating filters
- `details.html?id=1` - book details, likes, favorites, and personal rating
- `recommendations.html` - personalized recommendation dashboard

## Recommendation engine

The frontend builds a cached search index after loading the dataset. Recommendations are scored using matching genre, matching tags, selected book similarity, author affinity, saved favorites, liked books, personal ratings, public rating, and popularity. Results are cached and recalculated only when user preferences change.

## Run the frontend

Open `index.html` in a browser. For best local loading behavior, use a small static server:

```bash
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Optional Node backend

Install dependencies and start the Express API:

```bash
npm install
npm start
```

Then visit `http://localhost:3000`.

## API endpoints

- `GET /api/books`
- `GET /api/search?q=dune&genre=Science%20Fiction&rating=4`
- `GET /api/recommendations?bookId=3&genre=Science%20Fiction&liked=1,3&favorites=4,9`

## Data

The sample dataset is in `data/books.json` and includes 22 books with title, author, genre, rating, popularity, description, and tags.
