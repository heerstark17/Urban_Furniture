const productModel = require("../models/productModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const PRODUCT_TYPES = ["goods", "service", "combo"];

function money(value, label) {
  if (value === undefined || value === null || value === "") {
    throw badRequest(`${label} is required`, { code: "PRODUCT_PRICE_REQUIRED" });
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw badRequest(`${label} must be a number`);
  if (parsed < 0) throw badRequest(`${label} cannot be negative`);
  return Number(parsed.toFixed(2));
}

function normalizeProduct(data = {}) {
  const name = String(data.name ?? "").trim();
  const productType = String(data.productType ?? "").trim().toLowerCase();

  if (!name) throw badRequest("Product name is required", { code: "PRODUCT_NAME_REQUIRED" });
  if (name.length > 150) throw badRequest("Product name must be 150 characters or fewer");
  if (!PRODUCT_TYPES.includes(productType)) {
    throw badRequest("Product type must be goods, service, or combo", { code: "INVALID_PRODUCT_TYPE" });
  }

  return {
    name,
    productType,
    category: data.category === undefined || data.category === null || String(data.category).trim() === ""
      ? null
      : String(data.category).trim(),
    salesPrice: money(data.salesPrice, "Sales price"),
    purchasePrice: money(data.purchasePrice, "Purchase price"),
    imageUrl: data.imageUrl === undefined || data.imageUrl === null || String(data.imageUrl).trim() === ""
      ? null
      : String(data.imageUrl).trim(),
  };
}

async function getProducts() {
  return productModel.getAllProducts();
}

async function getProduct(id) {
  const product = await productModel.getProductById(id);
  if (!product) throw notFound("Product not found", { code: "PRODUCT_NOT_FOUND" });
  return product;
}

async function assertNameAvailable(name, excludeId = null) {
  if (await productModel.findByName(name, excludeId)) {
    throw conflict("A product with this name already exists", {
      code: "PRODUCT_NAME_TAKEN",
    });
  }
}

async function createProduct(data) {
  const productData = normalizeProduct(data);
  await assertNameAvailable(productData.name);
  return productModel.createProduct(productData);
}

async function updateProduct(id, data) {
  await getProduct(id);
  const productData = normalizeProduct(data);
  await assertNameAvailable(productData.name, id);
  return productModel.updateProduct(id, productData);
}

async function deleteProduct(id) {
  const product = await getProduct(id);
  if (!product.is_active) throw conflict("Product is already inactive");
  return productModel.deactivateProduct(id);
}

module.exports = {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
};
