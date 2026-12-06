const taxService = require("../services/taxService");

function parseId(id) {
    const parsedId = Number(id);

    if (!Number.isInteger(parsedId) || parsedId <= 0) {
        const error = new Error("Invalid tax ID");
        error.statusCode = 400;
        throw error;
    }

    return parsedId;
}

async function getTaxes(req, res, next) {
    try {
        const taxes = await taxService.getTaxes();

        res.status(200).json(taxes);
    } catch (error) {
        next(error);
    }
}

async function getTax(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const tax = await taxService.getTax(id);

        res.status(200).json(tax);
    } catch (error) {
        next(error);
    }
}

async function createTax(req, res, next) {
    try {
        const tax = await taxService.createTax(req.body);

        res.status(201).json(tax);
    } catch (error) {
        next(error);
    }
}

async function updateTax(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const tax = await taxService.updateTax(
            id,
            req.body
        );

        res.status(200).json(tax);
    } catch (error) {
        next(error);
    }
}

async function deleteTax(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const tax = await taxService.deleteTax(id);

        res.status(200).json({
            message: "Tax deactivated successfully",
            tax
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    getTaxes,
    getTax,
    createTax,
    updateTax,
    deleteTax
};
