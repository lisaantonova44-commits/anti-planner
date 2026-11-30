export default function handler(req, res) {
  res.status(200).json({ configured: Boolean(process.env.OPENAI_API_KEY) });
}
