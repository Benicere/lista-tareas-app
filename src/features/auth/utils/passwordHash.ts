import bcrypt from "bcryptjs";

// Cost 12: ~250ms por hash — lo suficientemente lento para fuerza bruta,
// imperceptible para el usuario en el login.
const COST = 12;

export const hashPassword = async (plaintext: string): Promise<string> =>
  bcrypt.hash(plaintext, COST);

export const verifyPassword = async (
  plaintext: string,
  hash: string
): Promise<boolean> => bcrypt.compare(plaintext, hash);
