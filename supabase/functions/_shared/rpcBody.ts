// Lo que contestó una función de la base por PostgREST. Una que devuelve void contesta 204 sin cuerpo, y eso es que salió
// bien, no una falla. Un cuerpo cortado sí lanza, y quien llama lo trata como falla de red
export async function rpcBody(reply: Response): Promise<unknown> {
  const text = await reply.text();
  return text === '' ? null : (JSON.parse(text) as unknown);
}
