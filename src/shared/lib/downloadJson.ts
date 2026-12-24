/**
 * Descarga cualquier objeto serializable como un archivo JSON.
 * Reemplaza el patron repetido de createElement('a').click() en exportTasks/Checklists/AllData.
 */
export const downloadJson = (data: unknown, filename: string): void => {
  const dataStr = JSON.stringify(data, null, 2);
  const dataUri = "data:application/json;charset=utf-8," + encodeURIComponent(dataStr);
  const link = document.createElement("a");
  link.setAttribute("href", dataUri);
  link.setAttribute("download", filename);
  link.click();
};
