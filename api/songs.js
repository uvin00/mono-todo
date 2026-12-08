export default async function handler(req, res) {
  const { term } = req.query;

  if (!term || !String(term).trim()) {
    return res.status(200).json({ results: [] });
  }

  try {
    const query = encodeURIComponent(String(term).trim());
    // 1순위: 한국 스토어 검색, 결과 없으면 글로벌 스토어 재검색
    let response = await fetch(
      `https://itunes.apple.com/search?term=${query}&entity=song&limit=15&country=KR`
    );
    let data = await response.json();

    if (!data.results || data.results.length === 0) {
      response = await fetch(
        `https://itunes.apple.com/search?term=${query}&entity=song&limit=15`
      );
      data = await response.json();
    }

    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate');
    return res.status(200).json({ results: data.results || [] });
  } catch (error) {
    return res.status(500).json({ results: [], error: error.message });
  }
}