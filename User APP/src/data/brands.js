const zaraLogo = null; // web image asset, not bundled in the app
const forever21Logo = null; // web image asset, not bundled in the app
const pumaLogo = null; // web image asset, not bundled in the app
const levisLogo = null; // web image asset, not bundled in the app
const tommyHilfigerLogo = null; // web image asset, not bundled in the app
const fabindiaLogo = null; // web image asset, not bundled in the app
const bibaLogo = null; // web image asset, not bundled in the app
const manyavarLogo = null; // web image asset, not bundled in the app
const allenSollyLogo = null; // web image asset, not bundled in the app
const pantaloonsLogo = null; // web image asset, not bundled in the app

export const brands = [
  {
    id: 1,
    name: "Zara",
    logo: zaraLogo,
  },
  {
    id: 2,
    name: "Forever 21",
    logo: forever21Logo,
  },
  {
    id: 3,
    name: "Puma",
    logo: pumaLogo,
  },
  {
    id: 4,
    name: "Levi's",
    logo: levisLogo,
  },
  {
    id: 5,
    name: "Tommy Hilfiger",
    logo: tommyHilfigerLogo,
  },
  {
    id: 6,
    name: "Fabindia",
    logo: fabindiaLogo,
  },
  {
    id: 7,
    name: "Biba",
    logo: bibaLogo,
  },
  {
    id: 8,
    name: "Manyavar",
    logo: manyavarLogo,
  },
  {
    id: 9,
    name: "Allen Solly",
    logo: allenSollyLogo,
  },
  {
    id: 10,
    name: "Pantaloons",
    logo: pantaloonsLogo,
  },
];

export const getBrandById = (id) => brands.find((b) => b.id === parseInt(id));
