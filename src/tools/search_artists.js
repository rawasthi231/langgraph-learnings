import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { tool } from "@langchain/core/tools";
import * as z from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// NOTE: This assumes you have an 'artists.json' file in the same directory.
const data = JSON.parse(
  readFileSync(join(__dirname, "../temp/artists.json"), "utf-8")
);

export const findArtists = tool(
  ({ genre, city, rating, performance_type, sub_genre }) => {
    console.log('findArtists', { genre, city, rating, performance_type, sub_genre });
    const filteredData = data.filter((artist) => {
      if (
        genre &&
        !artist.genres.some((g) => g.toLowerCase() === genre.toLowerCase())
      )
        return false;
      if (
        sub_genre &&
        !artist.subGenres.some(
          (sg) => sg.toLowerCase() === sub_genre.toLowerCase()
        )
      )
        return false;
      if (city && artist.city.toLowerCase() !== city.toLowerCase())
        return false;
      if (rating && artist.rating < rating) return false;
      if (
        performance_type &&
        !artist.performanceType
          .toLowerCase()
          .includes(performance_type.toLowerCase())
      )
        return false;
      return true;
    });

    console.log('filteredData', filteredData);
    return `Found ${filteredData.length} artists: ${JSON.stringify(
      filteredData.slice(0, 3)
    )}`;
  },
  {
    name: "findArtists",
    description:
      "Find artists based on criteria (genre, city, rating, etc.) from the artist database.",
    schema: z.object({
      genre: z.string().optional().describe("Genre of the artist"),
      sub_genre: z
        .string()
        .optional()
        .describe(
          "Sub-genre of the artist like classical, modern, Hip-Hop, etc."
        ),
      city: z.string().optional().describe("City of the artist"),
      rating: z.number().optional().describe("Minimum rating of the artist"),
      performance_type: z
        .string()
        .optional()
        .describe("Type of performance (e.g., live, virtual)"),
    }),
  }
);
