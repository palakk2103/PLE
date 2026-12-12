// Mock categories used ONLY by the (localStorage-based) Offers Management demo module.
const clothingCategory = null; // web image asset, not bundled in the app
const shoesCategory = null; // web image asset, not bundled in the app
const bagsCategory = null; // web image asset, not bundled in the app
const jeweleryCategory = null; // web image asset, not bundled in the app
const accessoriesCategory = null; // web image asset, not bundled in the app
const athleticsCategory = null; // web image asset, not bundled in the app

export const categories = [
  {
    id: 1,
    name: "Clothing",
    description: "All apparel items (Tops, Bottoms, Dresses, Outerwear)",
    image: clothingCategory,
  },
  {
    id: 2,
    name: "Footwear",
    description: "All shoes and boots",
    image: shoesCategory,
  },
  {
    id: 3,
    name: "Bags",
    description: "Handbags and crossbody bags",
    image: bagsCategory,
  },
  {
    id: 4,
    name: "Jewelry",
    description: "Necklaces and watches",
    image: jeweleryCategory,
  },
  {
    id: 5,
    name: "Accessories",
    description: "Sunglasses, belts, scarves",
    image: accessoriesCategory,
  },
  {
    id: 6,
    name: "Athletic",
    description: "Sport-specific clothing and shoes",
    image: athleticsCategory,
  },
];
