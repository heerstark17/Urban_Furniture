const chartOfAccountService =
    require("../services/chartOfAccountService");

function parseId(id) {
    const parsedId = Number(id);

    if (!Number.isInteger(parsedId) || parsedId <= 0) {
        const error = new Error("Invalid account ID");
        error.statusCode = 400;
        throw error;
    }

    return parsedId;
}

async function getAccounts(req, res, next) {
    try {
        const accounts =
            await chartOfAccountService.getAccounts();

        res.status(200).json(accounts);
    } catch (error) {
        next(error);
    }
}

async function getAccount(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const account =
            await chartOfAccountService.getAccount(id);

        res.status(200).json(account);
    } catch (error) {
        next(error);
    }
}

async function createAccount(req, res, next) {
    try {
        const account =
            await chartOfAccountService.createAccount(req.body);

        res.status(201).json(account);
    } catch (error) {
        next(error);
    }
}

async function updateAccount(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const account =
            await chartOfAccountService.updateAccount(
                id,
                req.body
            );

        res.status(200).json(account);
    } catch (error) {
        next(error);
    }
}

async function deleteAccount(req, res, next) {
    try {
        const id = parseId(req.params.id);

        const account =
            await chartOfAccountService.deleteAccount(id);

        res.status(200).json({
            message: "Account deactivated successfully",
            account
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    getAccounts,
    getAccount,
    createAccount,
    updateAccount,
    deleteAccount
};