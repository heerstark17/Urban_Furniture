const productService = require("../services/productService");

function parseId(id) {
    const parsedId = Number(id);

    if (!Number.isInteger(parsedId) || parsedId <= 0) {
        const error = new Error("Invalid product ID");
        error.statusCode = 400;
        throw error;
    }

    return parsedId;
}

async function getProducts(req, res, next) {
    try {
        const products = await productService.getProducts();

        res.status(200).json(products);
    } catch (error) {
        next(error);
    }
}

async function getProduct(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const product = await productService.getProduct(id);

        res.status(200).json(product);
    } catch (error) {
        next(error);
    }
}

async function createProduct(req, res, next) {
    try {
        const product = await productService.createProduct(req.body);

        res.status(201).json(product);
    } catch (error) {
        next(error);
    }
}

async function updateProduct(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const product = await productService.updateProduct(
            id,
            req.body
        );

        res.status(200).json(product);
    } catch (error) {
        next(error);
    }
}

async function deleteProduct(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const product = await productService.deleteProduct(id);

        res.status(200).json({
            message: "Product deactivated successfully",
            product
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    getProducts,
    getProduct,
    createProduct,
    updateProduct,
    deleteProduct
};