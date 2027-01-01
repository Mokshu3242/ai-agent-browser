// Made-up pages with the kind of text such pages have.
const link = (url, name) => ({ url, name });
exports.GOAL = "Compare PyTorch, TensorFlow and JAX for a student who starts with deep learning in 2026";
exports.PAGES = {
  "https://docs.torch.example/tutorials/intro": { title: "Introduction to PyTorch Tensors", text: "Introduction to PyTorch Tensors\nIn this tutorial we use a problem of fitting y=sin(x) with a third order polynomial.\nPyTorch has over three hundred operations that work on tensors.", elements: [] },
  "https://www.mlnotes.example/pytorch-vs-tensorflow": { title: "PyTorch vs TensorFlow in 2026", text: "PyTorch vs TensorFlow in 2026\nPyTorch feels like normal Python, so beginners find it easier to debug than TensorFlow.\nMost new research papers with code use PyTorch.\nTensorFlow still has the most mature tools to run models on phones, with LiteRT.\nSubscribe to our newsletter.", elements: [] },
  "https://campus.example/first-framework": { title: "Which deep learning framework should a student learn first?", text: "Which deep learning framework should a student learn first?\nPick the framework that your course uses, because help from others matters more than speed.\nA student needs clear error messages and many free examples.\nJAX asks you to know functional programming first, which makes it hard as a first framework.", elements: [] },
  "https://speedlab.example/jax-review": { title: "JAX review: fast, but not for everyone", text: "JAX review: fast, but not for everyone\nJAX is often the fastest of the three on TPUs because it compiles the whole program.\nJAX has a smaller community than PyTorch, so there are fewer answers online.", elements: [] },
  "https://speedlab.example/tensorflow-review": { title: "TensorFlow review", text: "TensorFlow review\nTensorFlow with Keras lets a beginner build a first network in a few lines.\nGoogle now uses JAX for most of its own new models, so TensorFlow gets fewer new features.", elements: [] },
};
exports.search = (url) => {
  const words = decodeURIComponent(new URL(url).search).toLowerCase();
  const all = Object.entries(exports.PAGES).filter(([, { title }]) => title.toLowerCase().split(/\W+/).some((word) => word.length > 3 && words.includes(word)) || (words.includes("jax") && title.includes("JAX")));
  return { url, title: "Search", text: "", elements: all.map(([target, { title }]) => link(`https://duckduckgo.com/l/?uddg=${encodeURIComponent(target)}`, title)) };
};
/** Picks trivia first, like the real model did, and then what helps. */
exports.facts = (content) => {
  const page = /<page-[^>]+>\n([\s\S]*)<\/page-/.exec(content)[1].split("\n").slice(3).filter((line) => line.length > 12);
  const title = /<page-[^>]+>\n(.*)/.exec(content)[1];
  return { facts: [{ quote: title, text: `The title of the page is ${title}`, kind: "background" }, ...page.map((line) => ({ quote: line, text: line, kind: "comparison" }))].slice(0, 5) };
};
