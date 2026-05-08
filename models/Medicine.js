const mongoose = require("mongoose");

const medicineSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    manufacturer: {
      type: String,
      trim: true,
    },
    prices: [
      {
        store: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Store",
          required: true,
        },
        price: {
          type: Number,
          required: true,
          min: 0,
        },
        productUrl: {
          type: String,
          trim: true,
        },
      },
    ],
    inStock: {
      type: Boolean,
      default: true,
    },
    searchCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Medicine", medicineSchema);
