const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const booksPath = path.join(__dirname, "data", "books.json");

app.use(express.json());
app.use(express.static(__dirname));

function getBooks() {
  return JSON.parse(fs.readFileSync(booksPath, "utf8"));
}

app.get("/api/books", (req, res) => {
  res.json(getBooks());
});

app.get("/api/search", (req, res) => {
  const query = String(req.query.q || "").toLowerCase();
  const genre = String(req.query.genre || "All");
  const author = String(req.query.author || "All");
  const minRating = Number(req.query.rating || 0);

  const results = getBooks().filter((book) => {
    const searchable = `${book.title} ${book.author} ${book.genre} ${book.tags.join(" ")}`.toLowerCase();
    return (!query || searchable.includes(query))
      && (genre === "All" || book.genre === genre)
      && (author === "All" || book.author === author)
      && book.rating >= minRating;
  });

  res.json(results);
});

app.get("/api/recommendations", (req, res) => {
  const books = getBooks();
  const selectedId = Number(req.query.bookId || 0);
  const selected = books.find((book) => book.id === selectedId);
  const genres = String(req.query.genres || req.query.genre || selected?.genre || "")
    .split(",")
    .map((genre) => genre.trim())
    .filter(Boolean);
  const likedIds = String(req.query.liked || "")
    .split(",")
    .map(Number)
    .filter(Boolean);
  const favoriteIds = String(req.query.favorites || "")
    .split(",")
    .map(Number)
    .filter(Boolean);
  const preferredTags = new Set();
  const preferredGenres = new Set(genres);

  [...likedIds, ...favoriteIds, selectedId].forEach((id) => {
    const book = books.find((item) => item.id === id);
    if (!book) return;
    preferredGenres.add(book.genre);
    book.tags.forEach((tag) => preferredTags.add(tag));
  });

  const recommendations = books
    .filter((book) => book.id !== selectedId)
    .map((book) => ({
      ...book,
      score:
        book.popularity * 0.9
        + book.rating * 18
        + (preferredGenres.has(book.genre) ? 55 : 0)
        + book.tags.reduce((sum, tag) => sum + (preferredTags.has(tag) ? 18 : 0), 0)
        + (likedIds.includes(book.id) ? 18 : 0)
        + (favoriteIds.includes(book.id) ? 24 : 0)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  res.json(recommendations);
});

app.listen(PORT, () => {
  console.log(`Library Book Suggestion System running at http://localhost:${PORT}`);
});
