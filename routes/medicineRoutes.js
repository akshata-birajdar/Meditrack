const express = require("express");
const {
  getMedicines,
  createMedicine,
  searchMedicine,
  getMedicineSuggestions,
  getTrendingMedicines,
  getMyMedicines,
  updateMedicine,
  deleteMedicine,
} = require("../controllers/medicineController");
const { authenticateUser, requirePharmacy } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", getMedicines);
router.post("/", authenticateUser, requirePharmacy, createMedicine);
router.get("/search", searchMedicine);
router.get("/suggestions", getMedicineSuggestions);
router.get("/trending", getTrendingMedicines);
router.get("/my-medicines", authenticateUser, requirePharmacy, getMyMedicines);
router.put("/:id", authenticateUser, requirePharmacy, updateMedicine);
router.delete("/:id", authenticateUser, requirePharmacy, deleteMedicine);

module.exports = router;
