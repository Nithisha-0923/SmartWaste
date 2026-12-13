// Waste categories, disposal tips, and keyword -> bin mapping used by the "Identify Waste" tool.
const BINS = {
  wet: {
    name: "Wet waste", bin: "Green bin", color: "#2e9d4a", emoji: "🍎",
    tips: ["Put food scraps, peels and garden waste here.", "Drain liquids first and avoid plastic bags.",
           "Compost at home if you can."],
  },
  dry: {
    name: "Dry waste", bin: "Blue bin", color: "#1e88e5", emoji: "♻️",
    tips: ["Rinse bottles, cans and containers.", "Flatten cartons and boxes.", "Keep paper dry so it can be recycled."],
  },
  hazardous: {
    name: "Hazardous waste", bin: "Red bin / special pickup", color: "#e53935", emoji: "☣️",
    tips: ["Never mix with other waste.", "Keep in a sealed container.", "Hand over at a hazardous-waste collection point."],
  },
  ewaste: {
    name: "E-waste", bin: "E-waste collection point", color: "#8e24aa", emoji: "🔌",
    tips: ["Do not throw in any bin.", "Give to an authorised e-waste recycler or take-back drive.",
           "Remove batteries before handing in."],
  },
  other: {
    name: "Sanitary / other waste", bin: "Black bin", color: "#546e7a", emoji: "🗑️",
    tips: ["Wrap sanitary items before disposal.", "Do not mix with recyclables."],
  },
};

const ITEM_KEYWORDS = {
  wet: ["banana", "orange", "apple", "lemon", "pineapple", "strawberry", "pomegranate", "fig", "jackfruit", "custard apple",
        "broccoli", "cauliflower", "cucumber", "zucchini", "cabbage", "artichoke", "bell pepper", "mushroom", "corn", "acorn",
        "pizza", "burrito", "bagel", "pretzel", "cheeseburger", "hotdog", "guacamole", "meat loaf", "carbonara", "ice cream",
        "potato", "mashed", "head cabbage", "food", "vegetable", "fruit", "peel", "leftover", "tea leaves", "coffee grounds",
        "egg", "rice", "bread", "flower", "leaf", "garden", "plate of food", "espresso", "soup", "dough"],
  dry: ["bottle", "water bottle", "pop bottle", "plastic bag", "carton", "cardboard", "paper", "newspaper", "envelope",
        "packet", "can", "tin", "wrapper", "box", "jar", "cup", "mug", "tray", "container", "crate", "bucket", "milk can",
        "beer bottle", "wine bottle", "soda", "shopping basket", "paper towel", "toilet tissue", "book jacket", "binder",
        "notebook", "magazine", "plastic", "glass", "metal", "aluminium", "foil", "cloth", "rag", "shoe", "sandal", "bag",
        "pencil case", "pen", "ballpoint", "rubber eraser", "tupperware", "pill bottle", "plate rack", "bubble"],
  hazardous: ["battery", "lighter", "matchstick", "syringe", "medicine", "pill", "paint", "spray", "aerosol", "pesticide",
              "bleach", "thinner", "chemical", "bulb", "tube light", "cfl", "thermometer", "nail polish", "engine oil", "cleaner"],
  ewaste: ["cellular telephone", "mobile phone", "cell phone", "iphone", "laptop", "notebook computer", "computer keyboard",
           "mouse", "monitor", "screen", "desktop computer", "remote control", "hard disc", "modem", "router", "printer",
           "charger", "cable", "earphone", "headphone", "speaker", "television", "radio", "ipod", "tablet", "joystick",
           "digital clock", "digital watch", "electric fan", "power drill", "iron", "microwave", "photocopier", "camera",
           "projector", "usb", "pendrive", "calculator", "cassette"],
  other: ["diaper", "nappy", "sanitary", "napkin", "tissue", "band aid", "bandage", "cigarette", "mask", "gloves",
          "cotton swab", "razor", "toothbrush", "ceramic", "broken", "dust", "sweepings", "hair"],
};

// Search a free-text term (or a list of model labels) and return the best bin key + matched keyword.
function matchBin(text) {
  const t = String(text || "").toLowerCase();
  let best = null;
  for (const [bin, words] of Object.entries(ITEM_KEYWORDS)) {
    for (const w of words) {
      if (t.includes(w) && (!best || w.length > best.word.length)) best = { bin, word: w };
    }
  }
  return best;
}

function classifyLabels(preds) {
  // preds: [{className, probability}] from MobileNet. Use the most confident label that maps to a bin.
  for (const p of preds) {
    for (const name of p.className.split(",")) {
      const m = matchBin(name.trim());
      if (m) return { ...m, label: p.className.split(",")[0].trim(), confidence: p.probability };
    }
  }
  return null;
}
