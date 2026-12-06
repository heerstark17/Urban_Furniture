const { pool } = require("../config/db");

const USER_COLUMNS = `
  id, login_id, full_name, email, password_hash, role, contact_id,
  is_active, created_at, updated_at
`;

async function findByEmail(email) {
  const result = await pool.query(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE LOWER(email) = LOWER($1) AND is_active = true`,
    [email],
  );
  return result.rows[0];
}

async function findById(id) {
  const result = await pool.query(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE id = $1 AND is_active = true`,
    [id],
  );
  return result.rows[0];
}

module.exports = {
  findByEmail,
  findById,
};
