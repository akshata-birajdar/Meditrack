const Medicine = require("../models/Medicine");
require("../models/Store");

const PRICE_WEIGHT = 0.7;
const DISTANCE_WEIGHT = 0.3;
const SUGGESTION_LIMIT = 10;
const SUGGESTION_CACHE_TTL_MS = 60 * 1000;
const suggestionCache = new Map();

const toRadians = (value) => (value * Math.PI) / 180;

const haversineDistanceKm = (lat1, lng1, lat2, lng2) => {
  const earthRadiusKm = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
};

const normalize = (value, min, max) => {
  if (!Number.isFinite(value)) {
    return 1;
  }
  if (max === min) {
    return 0;
  }
  return (value - min) / (max - min);
};

const createError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const normalizeName = (value) => String(value || "").trim().toLowerCase();

const levenshteinDistance = (source, target) => {
  const a = normalizeName(source);
  const b = normalizeName(target);
  const matrix = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0)
  );

  for (let i = 0; i <= a.length; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
};

const getFuzzySimilarityScore = (query, candidate) => {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return 0;
  if (c.includes(q)) return 1;

  const distance = levenshteinDistance(q, c);
  const maxLength = Math.max(q.length, c.length);
  return Math.max(0, 1 - distance / Math.max(1, maxLength));
};

const buildSuggestionCacheKey = (query, userLat, userLng) =>
  `${normalizeName(query)}|${Number.isFinite(userLat) ? userLat.toFixed(3) : "na"}|${
    Number.isFinite(userLng) ? userLng.toFixed(3) : "na"
  }`;

const cleanExpiredSuggestionCache = () => {
  const now = Date.now();
  suggestionCache.forEach((value, key) => {
    if (value.expiresAt <= now) suggestionCache.delete(key);
  });
};

const incrementMedicineSearchCount = async (trimmedName, results) => {
  const normalizedQuery = normalizeName(trimmedName);
  if (!normalizedQuery) return;

  const exactMatch = results.find(
    (result) => normalizeName(result.name) === normalizedQuery
  );
  const targetName = exactMatch ? exactMatch.name : results[0]?.name;
  if (!targetName) return;

  await Medicine.updateMany(
    { name: { $regex: `^${targetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } },
    { $inc: { searchCount: 1 } }
  );
};

exports.getMedicines = async (req, res, next) => {
  try {
    const medicines = await Medicine.find().sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      message: "Medicines fetched successfully.",
      data: medicines,
    });
  } catch (error) {
    return next(error);
  }
};

exports.createMedicine = async (req, res, next) => {
  try {
    const medicine = await Medicine.create({
      ...req.body,
      createdBy: req.user._id,
    });
    return res.status(201).json({
      success: true,
      message: "Medicine created successfully.",
      data: medicine,
    });
  } catch (error) {
    error.statusCode = 400;
    return next(error);
  }
};

exports.getMyMedicines = async (req, res, next) => {
  try {
    const medicines = await Medicine.find({ createdBy: req.user._id })
      .populate("prices.store")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: "Your medicines fetched successfully.",
      data: medicines,
    });
  } catch (error) {
    return next(error);
  }
};

exports.updateMedicine = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, inStock, price, storeId } = req.body;

    const medicine = await Medicine.findById(id);
    if (!medicine) {
      return next(createError(404, "Medicine not found."));
    }

    if (String(medicine.createdBy) !== String(req.user._id)) {
      return next(createError(403, "Forbidden: not the medicine owner."));
    }

    if (name !== undefined) {
      medicine.name = String(name).trim();
    }

    if (inStock !== undefined) {
      medicine.inStock = Boolean(inStock);
    }

    if (price !== undefined) {
      const numericPrice = Number(price);
      if (!Number.isFinite(numericPrice) || numericPrice < 0) {
        return next(createError(400, "Price must be a valid non-negative number."));
      }

      if (!Array.isArray(medicine.prices) || medicine.prices.length === 0) {
        return next(createError(400, "Medicine has no price entries to update."));
      }

      if (storeId) {
        const priceEntry = medicine.prices.find(
          (entry) => String(entry.store) === String(storeId)
        );
        if (!priceEntry) {
          return next(createError(404, "Price entry for the selected store not found."));
        }
        priceEntry.price = numericPrice;
      } else {
        medicine.prices[0].price = numericPrice;
      }
    }

    await medicine.save();

    const updatedMedicine = await Medicine.findById(id).populate("prices.store");

    return res.status(200).json({
      success: true,
      message: "Medicine updated successfully.",
      data: updatedMedicine,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      error.statusCode = 400;
    }
    return next(error);
  }
};

exports.deleteMedicine = async (req, res, next) => {
  try {
    const { id } = req.params;
    const medicine = await Medicine.findById(id);

    if (!medicine) {
      return next(createError(404, "Medicine not found."));
    }

    if (String(medicine.createdBy) !== String(req.user._id)) {
      return next(createError(403, "Forbidden: not the medicine owner."));
    }

    await Medicine.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Medicine deleted successfully.",
      data: null,
    });
  } catch (error) {
    return next(error);
  }
};

exports.searchMedicine = async (req, res, next) => {
  try {
    const { name, lat, lng } = req.query;
    const trimmedName = typeof name === "string" ? name.trim() : "";

    if (!trimmedName) {
      return next(createError(400, "Query parameter 'name' is required."));
    }

    const hasLat = lat !== undefined;
    const hasLng = lng !== undefined;

    if (hasLat !== hasLng) {
      return next(
        createError(400, "Both 'lat' and 'lng' are required when location is provided.")
      );
    }

    const userLat = hasLat ? Number(lat) : null;
    const userLng = hasLng ? Number(lng) : null;

    if (
      (hasLat && !Number.isFinite(userLat)) ||
      (hasLng && !Number.isFinite(userLng))
    ) {
      return next(createError(400, "'lat' and 'lng' must be valid numbers."));
    }

    const medicines = await Medicine.find({
      name: { $regex: trimmedName, $options: "i" },
    }).populate("prices.store");

    const rawResults = medicines.flatMap((medicine) =>
      medicine.prices
        .filter((priceEntry) => priceEntry.store)
        .map((priceEntry) => {
          const store = priceEntry.store;
          let distance = null;

          if (
            Number.isFinite(userLat) &&
            Number.isFinite(userLng) &&
            Number.isFinite(store.latitude) &&
            Number.isFinite(store.longitude)
          ) {
            distance = haversineDistanceKm(
              userLat,
              userLng,
              store.latitude,
              store.longitude
            );
          }

          return {
            name: medicine.name,
            price: priceEntry.price,
            store: {
              id: store._id,
              name: store.name,
              address: store.address,
              latitude: store.latitude,
              longitude: store.longitude,
            },
            distance,
          };
        })
    );

    const prices = rawResults.map((item) => item.price);
    const distances = rawResults
      .map((item) => item.distance)
      .filter((distance) => Number.isFinite(distance));

    const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
    const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
    const minDistance = distances.length > 0 ? Math.min(...distances) : 0;
    const maxDistance = distances.length > 0 ? Math.max(...distances) : 0;

    const results = rawResults.map((item) => {
      const normalizedPrice = normalize(item.price, minPrice, maxPrice);
      const normalizedDistance = Number.isFinite(item.distance)
        ? normalize(item.distance, minDistance, maxDistance)
        : 1;

      const score =
        normalizedPrice * PRICE_WEIGHT + normalizedDistance * DISTANCE_WEIGHT;

      return {
        ...item,
        score,
        bestOption: false,
      };
    });

    results.sort((a, b) => a.score - b.score);

    if (results.length > 0) {
      results[0].bestOption = true;
    }

    await incrementMedicineSearchCount(trimmedName, results);

    return res.status(200).json({
      success: true,
      message: "Medicine search completed successfully.",
      data: results,
    });
  } catch (error) {
    return next(error);
  }
};

exports.getMedicineSuggestions = async (req, res, next) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const userLat = Number(req.query.lat);
    const userLng = Number(req.query.lng);

    if (query.length < 2) {
      return res.status(200).json({ success: true, suggestions: [] });
    }

    cleanExpiredSuggestionCache();
    const cacheKey = buildSuggestionCacheKey(query, userLat, userLng);
    const cached = suggestionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.status(200).json({ success: true, suggestions: cached.suggestions });
    }

    const uniqueNameStats = await Medicine.aggregate([
      {
        $group: {
          _id: { $toLower: "$name" },
          name: { $first: "$name" },
          popularity: { $max: { $ifNull: ["$searchCount", 0] } },
          inStockCount: { $sum: { $cond: ["$inStock", 1, 0] } },
          medicineIds: { $addToSet: "$_id" },
        },
      },
      {
        $project: {
          _id: 0,
          key: "$_id",
          name: 1,
          popularity: 1,
          hasInStock: { $gt: ["$inStockCount", 0] },
          medicineIds: 1,
        },
      },
    ]);

    const normalizedQuery = normalizeName(query);
    const candidatePool = uniqueNameStats
      .map((item) => {
        const normalizedName = normalizeName(item.name);
        const startsWith = normalizedName.startsWith(normalizedQuery);
        const contains = normalizedName.includes(normalizedQuery);
        const fuzzyScore = getFuzzySimilarityScore(normalizedQuery, normalizedName);
        const isRelevant = startsWith || contains || fuzzyScore >= 0.5;
        return {
          ...item,
          normalizedName,
          startsWith,
          contains,
          fuzzyScore,
          isRelevant,
        };
      })
      .filter((item) => item.isRelevant);

    const nameToNearestDistance = {};
    if (Number.isFinite(userLat) && Number.isFinite(userLng) && candidatePool.length > 0) {
      const candidateNames = candidatePool.map((item) => item.name);
      const medicines = await Medicine.find({ name: { $in: candidateNames } })
        .populate("prices.store", "latitude longitude")
        .select("name prices");

      medicines.forEach((medicine) => {
        medicine.prices.forEach((entry) => {
          const store = entry.store;
          if (
            store &&
            Number.isFinite(store.latitude) &&
            Number.isFinite(store.longitude)
          ) {
            const distance = haversineDistanceKm(
              userLat,
              userLng,
              store.latitude,
              store.longitude
            );
            const key = normalizeName(medicine.name);
            if (
              !Number.isFinite(nameToNearestDistance[key]) ||
              distance < nameToNearestDistance[key]
            ) {
              nameToNearestDistance[key] = distance;
            }
          }
        });
      });
    }

    const finiteDistances = Object.values(nameToNearestDistance).filter((value) =>
      Number.isFinite(value)
    );
    const minDistance = finiteDistances.length ? Math.min(...finiteDistances) : 0;
    const maxDistance = finiteDistances.length ? Math.max(...finiteDistances) : 0;

    const rankedSuggestions = candidatePool
      .map((candidate) => {
        const distance = nameToNearestDistance[candidate.key];
        const distanceBoost = Number.isFinite(distance)
          ? (1 - normalize(distance, minDistance, maxDistance)) * 12
          : 0;
        const popularityBoost = Math.min(20, candidate.popularity * 0.8);
        const stockBoost = candidate.hasInStock ? 10 : 0;
        const positionBoost = candidate.startsWith ? 45 : candidate.contains ? 20 : 0;
        const fuzzyBoost = candidate.fuzzyScore * 25;

        return {
          name: candidate.name,
          popularityScore: Math.round(
            Math.max(1, popularityBoost + stockBoost + distanceBoost + positionBoost + fuzzyBoost)
          ),
          rankSortScore:
            positionBoost * 1000 +
            fuzzyBoost * 100 +
            popularityBoost * 10 +
            stockBoost +
            distanceBoost,
        };
      })
      .sort((a, b) => {
        if (b.rankSortScore !== a.rankSortScore) {
          return b.rankSortScore - a.rankSortScore;
        }
        return a.name.localeCompare(b.name);
      })
      .slice(0, SUGGESTION_LIMIT)
      .map(({ name, popularityScore }) => ({ name, popularityScore }));

    suggestionCache.set(cacheKey, {
      suggestions: rankedSuggestions,
      expiresAt: Date.now() + SUGGESTION_CACHE_TTL_MS,
    });

    return res.status(200).json({
      success: true,
      suggestions: rankedSuggestions,
    });
  } catch (error) {
    return next(error);
  }
};

exports.getTrendingMedicines = async (req, res, next) => {
  try {
    const trending = await Medicine.aggregate([
      {
        $group: {
          _id: { $toLower: "$name" },
          name: { $first: "$name" },
          popularity: { $max: { $ifNull: ["$searchCount", 0] } },
          inStockCount: { $sum: { $cond: ["$inStock", 1, 0] } },
          updatedAt: { $max: "$updatedAt" },
        },
      },
      {
        $project: {
          _id: 0,
          name: 1,
          popularityScore: {
            $add: ["$popularity", { $multiply: ["$inStockCount", 2] }],
          },
          updatedAt: 1,
        },
      },
      { $sort: { popularityScore: -1, updatedAt: -1, name: 1 } },
      { $limit: 8 },
    ]);

    return res.status(200).json({
      success: true,
      message: "Trending medicines fetched successfully.",
      data: trending,
    });
  } catch (error) {
    return next(error);
  }
};
