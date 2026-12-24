/** Valida la fortaleza de la contraseña y devuelve errores legibles. */
export const validatePassword = (password: string): string[] => {
  const errors: string[] = [];

  if (password.length < 8)
    errors.push("Debe tener al menos 8 caracteres");

  if (password.length > 72)
    errors.push("No puede superar los 72 caracteres");

  if (!/[A-Za-z]/.test(password))
    errors.push("Debe tener al menos una letra");

  if (!/[0-9]/.test(password))
    errors.push("Debe tener al menos un número");

  // Prevenir contraseñas triviales
  const trivial = ["12345678", "password", "contraseña", "11111111", "00000000"];
  if (trivial.includes(password.toLowerCase()))
    errors.push("La contraseña es demasiado común");

  return errors;
};

export const isPasswordValid = (password: string): boolean =>
  validatePassword(password).length === 0;
