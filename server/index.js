import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT || 8787);
const openAiModel = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const geminiModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, "../dist");

app.disable("x-powered-by");

app.use(express.json({ limit: "1mb" }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiProvider: process.env.OPENAI_API_KEY ? "openai" : process.env.GEMINI_API_KEY ? "gemini" : "fallback",
  });
});

function getFallbackReviews(restaurantName, rating) {
  const tone = {
    1: "needs major improvement",
    2: "had a few positives but needs work",
    3: "was decent overall",
    4: "was very enjoyable",
    5: "was excellent",
  }[rating];

  return [
    `My visit to ${restaurantName} ${tone}. The experience matched a ${rating}-star rating, and I hope the restaurant keeps improving the overall service and food consistency.`,
    `${restaurantName} gave me a ${rating}-star experience. There were some memorable parts, but the visit also had areas that could be more polished.`,
    `I would rate ${restaurantName} ${rating} stars based on this visit. The overall experience felt honest, balanced, and close to what I expected.`,
    `${restaurantName} was a ${rating}-star visit for me. The food, ambience, and service together shaped my overall impression.`,
    `My experience at ${restaurantName} deserves ${rating} stars. It had its own strengths, and a few details influenced the final rating.`,
  ];
}

function parseReviewsFromText(text) {
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed.reviews)) {
      return parsed.reviews;
    }
  } catch {
    return [];
  }

  return [];
}

function cleanReviews(reviews) {
  return reviews
    .map((review) => String(review).replace(/^[-*\d.\s]+/, "").trim())
    .filter(Boolean)
    .filter((review, index, allReviews) => allReviews.indexOf(review) === index)
    .slice(0, 5);
}

function buildReviewPrompt({ restaurantName, rating, randomSeed }) {
  return `Generate exactly 5 unique review suggestions for ${restaurantName}.

Rating: ${rating} out of 5.
Random seed: ${randomSeed}.

Rules:
- Return only JSON in this shape: {"reviews":["...","...","...","...","..."]}
- Each review must be different in wording, rhythm, and emphasis.
- Match the star rating honestly.
- Keep each review between 18 and 42 words.
- Use the restaurant name naturally in some, but not all, reviews.
- Do not mention AI, generated text, prompts, or copying.
- Do not invent specific staff names, exact dishes, discounts, or events.
- Avoid repetitive phrases such as "overall experience" in every review.`;
}

function extractJsonText(text) {
  const trimmed = String(text || "").trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    return trimmed.slice(start, end + 1);
  }

  return trimmed;
}

async function generateWithOpenAI({ restaurantName, rating, randomSeed }) {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await client.responses.create({
    model: openAiModel,
    temperature: 0.95,
    input: [
      {
        role: "system",
        content:
          "You generate natural, honest restaurant review suggestions. Return only valid JSON with a reviews array.",
      },
      {
        role: "user",
        content: buildReviewPrompt({ restaurantName, rating, randomSeed }),
      },
    ],
  });

  return cleanReviews(parseReviewsFromText(extractJsonText(response.output_text || "")));
}

async function generateWithGemini({ restaurantName, rating, randomSeed }) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        generationConfig: {
          temperature: 0.95,
          responseMimeType: "application/json",
        },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: buildReviewPrompt({ restaurantName, rating, randomSeed }),
              },
            ],
          },
        ],
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini request failed: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  return cleanReviews(parseReviewsFromText(extractJsonText(text)));
}

app.post("/api/generate-reviews", async (req, res) => {
  const restaurantName = String(req.body.restaurantName || "").trim();
  const rating = Number(req.body.rating);
  const randomSeed = String(req.body.randomSeed || Date.now());

  if (!restaurantName || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "Restaurant name and rating from 1 to 5 are required." });
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const reviews = await generateWithOpenAI({ restaurantName, rating, randomSeed });

      if (reviews.length >= 5) {
        return res.json({ reviews, source: "openai" });
      }
    } catch (error) {
      console.error("OpenAI review generation failed:", error.message);
    }
  }

  if (process.env.GEMINI_API_KEY) {
    try {
      const reviews = await generateWithGemini({ restaurantName, rating, randomSeed });

      if (reviews.length >= 5) {
        return res.json({ reviews, source: "gemini" });
      }
    } catch (error) {
      console.error("Gemini review generation failed:", error.message);
    }
  }

  return res.status(200).json({
    reviews: getFallbackReviews(restaurantName, rating),
    source: "fallback",
  });
});

app.use(express.static(distPath));

app.get(/^(?!\/api).*/, (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(port, () => {
  console.log(`AI review API running at http://127.0.0.1:${port}`);
});
