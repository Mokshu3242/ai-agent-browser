// The names of tools, languages and fields that jobs ask for, with other ways to write
// them, and a reader that finds them in a text. "k8s" and "Kubernetes" are one thing here.

/**
 * By kind: when a job says "Java or Go", one of the same kind is enough.
 * "^" marks a name that is also a plain word, so it only counts with these capitals.
 */
const NAMES = {
  language: "Python|python3; Java; JavaScript|js|ecmascript; TypeScript; C++|cpp; C#|csharp; ^C; ^Go|golang; ^Rust; Ruby; PHP; ^Swift; Kotlin; ^Scala; ^R; MATLAB; ^Julia; Perl; Haskell; Elixir; Erlang; Clojure; ^Dart; Lua; Fortran; COBOL; Solidity; Bash|shell scripting|shell script|bash scripting; PowerShell; Assembly language; VHDL; Verilog; SystemVerilog; Objective-C; VBA; SAS; Stata; OCaml; F#",
  query: "SQL; NoSQL; GraphQL",
  frontend: "React|reactjs|react js; Next.js|nextjs; Vue|vuejs|vue js; Angular|angularjs; Svelte|sveltekit; Redux; Tailwind CSS|tailwind|tailwindcss; HTML|html5; CSS|css3; Sass|scss; Webpack; Vite; jQuery; D3|d3 js; Three.js|threejs; WebGL; Storybook; Remix",
  mobile: "React Native; Flutter; SwiftUI; UIKit; Jetpack Compose; iOS; Android; Electron",
  backend: "Node.js|nodejs|^Node; ^Express|express js|expressjs; NestJS|nest js; Django; ^Flask; FastAPI|fast api; ^Spring|spring boot|springboot; Ruby on Rails|^Rails; Laravel; .NET|dotnet|asp dotnet|dotnet core; REST APIs|^REST|rest api|restful|restful api; gRPC; WebSockets|websocket; Microservices|microservice; OAuth|oauth2",
  database: "PostgreSQL|postgres; MySQL; SQLite; MongoDB|mongo; Redis; Cassandra; DynamoDB; Elasticsearch|elastic search|opensearch; Neo4j; Oracle Database|oracle db; SQL Server|mssql; Supabase; Firebase|firestore; MariaDB; Couchbase; ClickHouse; DuckDB",
  vectors: "pgvector; Pinecone; Weaviate; FAISS; Chroma|chromadb; Milvus; Qdrant; Vector databases|vector database|vector db|vector store|vector search",
  warehouse: "^Snowflake; BigQuery|big query; Redshift; Databricks; Unity Catalog; Microsoft Fabric; Trino|presto; Synapse|azure synapse",
  cloud: "AWS|amazon web services; Google Cloud|gcp|google cloud platform; Azure|microsoft azure; Vercel; Heroku; Cloudflare Workers; DigitalOcean",
  cloudParts: "Amazon S3|s3|aws s3; EC2; AWS Lambda|lambda functions; SageMaker; ECS; EKS; GKE; Vertex AI; Bedrock; CloudFormation; Kinesis; SQS; Azure ML|azure machine learning",
  ops: "Docker|dockerized|dockerize|containerization; Kubernetes|k8s; Terraform; Ansible; Helm charts|^Helm; Jenkins; GitHub Actions; GitLab CI; CircleCI|circle ci; CI/CD|cicd|continuous integration|continuous delivery|continuous deployment; Argo CD|argocd; Nginx; Linux|ubuntu; Unix; Serverless; Infrastructure as code",
  watching: "Prometheus; Grafana; Datadog; Splunk; Sentry; OpenTelemetry; New Relic; Observability|monitoring and observability; Honeycomb; PagerDuty",
  versions: "Git; GitHub; GitLab; Bitbucket; Subversion|svn",
  streams: "Kafka|apache kafka; RabbitMQ; Apache Flink|flink; Pub/Sub; Celery; Apache Pulsar|pulsar; NATS; Spark Streaming|structured streaming; Temporal io",
  pipelines: "Apache Spark|^Spark|pyspark; Hadoop|mapreduce; Airflow|apache airflow; dbt; Dagster; Prefect; Apache Beam; Hive|apache hive; ETL|elt|etl pipeline; Data pipelines|data pipeline; Data warehousing|data warehouse; Data modeling|data modelling; Data engineering; Delta Lake; Apache Iceberg",
  frameworks: "PyTorch|torch; TensorFlow; Keras; JAX",
  mlTools: "scikit-learn|sklearn; XGBoost; LightGBM; CatBoost; Hugging Face|huggingface|hugging face transformers; LangChain; LangGraph; LlamaIndex|llama index; vLLM; Ollama; ONNX; TensorRT; CUDA; MLflow; Weights & Biases|weights biases|wandb; Kubeflow; Ray Serve|^Ray; DeepSpeed; OpenCV; spaCy; NLTK; Triton; TensorBoard; DVC; PEFT; OpenAI API|openai apis; SGLang; TensorRT-LLM|tensorrt llm; Megatron-LM|megatron; Horovod; LlamaCpp|llama cpp; Pydantic; DSPy; CrewAI; AutoGen; Model Context Protocol|^MCP; Slurm; LangSmith; Metaflow; Feast",
  data: "pandas; NumPy; SciPy; Matplotlib; Seaborn; Plotly; Polars; Jupyter|jupyter notebook; Streamlit; Gradio",
  charts: "Tableau; Power BI|powerbi; Looker; Microsoft Excel|^Excel|ms excel; Metabase; Superset",
  field: "Machine learning|ml; Deep learning; Natural language processing|nlp; Computer vision; Reinforcement learning|^RL; Generative AI|genai|gen ai; Large language models|llm|large language model; Retrieval-augmented generation|^RAG|retrieval augmented generation|rag pipeline; Recommender systems|recommendation system|recommender system|recommendation engine; Speech recognition|asr; Time series|time series forecasting; Information retrieval; Robotics; Data science; Bioinformatics; Computational biology; Causal inference; Bayesian statistics|bayesian inference|bayesian method; Statistics|statistical analysis|statistical modeling; Linear algebra; Graph neural networks|gnn|graph neural network; Diffusion models|diffusion model; Computer graphics; Cybersecurity|cyber security; Cryptography; Embedded systems|embedded system; Signal processing",
  method: "Fine-tuning|fine tune|fine tuned|finetuning; ^LoRA|qlora; ^RLHF; Prompt engineering|prompt design; Embeddings|embedding; Transformers|transformer|transformer model|transformer architecture; Convolutional neural networks|cnn|convolutional neural network; Quantization; Distributed training; Model serving|model deployment|model inference; MLOps|ml ops; Feature engineering; Model evaluation; AI agents|ai agent|llm agent|agentic|agentic workflow; Hyperparameter tuning; Anomaly detection; Object detection; Image segmentation; A/B testing|ab testing|ab test|a b test; Experiment design|experimental design|design of experiments; Data visualization; Web scraping",
  practice: "Unit testing|unit test; Integration testing|integration test; End-to-end testing|e2e testing|e2e test|end to end test; Test-driven development|tdd|test driven development; Code review; Agile; Scrum; Kanban; Data structures|data structure; Algorithms|algorithm; Object-oriented programming|oop|object oriented programming|object oriented design; Distributed systems|distributed system; System design; Accessibility|a11y|wcag; Responsive design; Design systems|design system; Operating systems|operating system; Computer networking|network protocol; Multithreading|multi threading|concurrency; Performance tuning|performance optimization; Technical writing; Peer-reviewed publications|peer reviewed publication|publications",
  testTools: "Jest; Testing Library|react testing library; Cypress; Playwright; Selenium; pytest; JUnit; Vitest; Mocha; Postman",
  work: "Jira; Confluence; Figma; Adobe Photoshop|photoshop; Salesforce; SAP; ServiceNow; HubSpot; Google Analytics; SEO; Unity|unity3d; Unreal Engine; ROS|ros2; AutoCAD; SolidWorks; LaTeX; Simulink; Arduino; Raspberry Pi; FPGA; PLC; Bloomberg Terminal; QuickBooks; Financial modeling|financial modelling; Project management; Product management; User research; Customer service; Copywriting; Epic EHR",
};

/** Who has the first also has the others, so those aren't missing. */
const IMPLIES = [
  [["PostgreSQL", "MySQL", "SQLite", "SQL Server", "MariaDB", "BigQuery", "Redshift", "DuckDB"], ["SQL"]],
  [["MongoDB", "DynamoDB", "Cassandra", "Redis", "Firebase"], ["NoSQL"]],
  [["Amazon S3", "EC2", "AWS Lambda", "SageMaker", "ECS", "EKS", "DynamoDB", "Kinesis", "SQS", "Redshift", "Bedrock", "CloudFormation"], ["AWS"]],
  [["BigQuery", "GKE", "Vertex AI"], ["Google Cloud"]],
  [["Azure ML"], ["Azure"]],
  [["React", "Next.js", "Vue", "Angular", "Svelte", "Node.js", "Express", "TypeScript"], ["JavaScript"]],
  [["Next.js", "React Native"], ["React"]],
  [["GitHub Actions", "GitLab CI", "Jenkins", "CircleCI", "Argo CD"], ["CI/CD"]],
  [["GitHub", "GitLab", "Bitbucket", "GitHub Actions"], ["Git"]],
  [["EKS", "GKE", "Helm charts"], ["Kubernetes"]],
  [["pgvector", "Pinecone", "Weaviate", "FAISS", "Chroma", "Milvus", "Qdrant"], ["Vector databases", "Embeddings"]],
  [["PyTorch", "TensorFlow", "Keras", "JAX", "Convolutional neural networks", "Transformers"], ["Deep learning", "Machine learning"]],
  [["scikit-learn", "XGBoost", "LightGBM", "Deep learning", "Natural language processing", "Computer vision", "Reinforcement learning", "Large language models"], ["Machine learning"]],
  [["Retrieval-augmented generation", "LangChain", "LlamaIndex", "LoRA", "Prompt engineering"], ["Large language models", "Generative AI"]],
  [["Large language models"], ["Generative AI", "Natural language processing"]],
  [["LoRA", "PEFT"], ["Fine-tuning"]],
  [["Airflow", "ETL", "Dagster"], ["Data pipelines"]],
  [["pytest", "JUnit", "Jest", "Vitest"], ["Unit testing"]],
  [["Playwright", "Cypress"], ["End-to-end testing"]],
  [["Scrum"], ["Agile"]],
  [["FastAPI", "Express"], ["REST APIs"]],
];

const MOST_WORDS = 4;
/** ".NET" would lose its dot, and with it what it is. It keeps its length. */
const ready = (text) => String(text).replace(/(^|[^\w])\.net\b/gi, "$1dotnet");
/** The words of a text, with where they are. "Node.js" is two, "C++" is one. */
function tokensOf(text) {
  return [...text.matchAll(/[\p{L}\d]+[+#]*/gu)].map(({ 0: raw, index }) => ({ raw, word: raw.toLowerCase(), from: index, to: index + raw.length }));
}
const keyOf = (name) => tokensOf(ready(name)).map(({ word }) => word).join(" ");

const INDEX = new Map();
for (const [kind, list] of Object.entries(NAMES)) {
  for (const names of list.split(";")) {
    const all = names.trim().split("|");
    const name = all[0].replace("^", "");
    for (const one of all) INDEX.set(keyOf(one.replace("^", "")), { name, kind, cased: one.startsWith("^") ? one.slice(1) : "" });
  }
}
const KINDS = new Map([...INDEX.values()].map(({ name, kind }) => [name, kind]));

/** Plain words that look like a name: "Go to our site", "Spring 2027", "Series C", "R&D". */
function isPlainWord(text, { from, to }, cased) {
  if (text.slice(from, to) !== cased) return true;
  const before = text.slice(Math.max(0, from - 12), from);
  const after = text.slice(to, to + 14);
  if (cased.length === 1 && (/^\s*&|^-?(suite|level|corp)|^\.[A-Z]|^['’]/i.test(after) || /(series|class|grade|vitamin|plan|&|\b[a-z]\.)\s*$/i.test(before) || /[.\w]$/.test(before))) return true;
  if (cased === "Spring" && /^\s*('?\d|semester|term|intern|break|quarter|co-?op)/i.test(after)) return true;
  // The first word of a sentence has a capital anyway.
  return /(^|[.!?:]\s+|\n[\s\-•*]*)$/.test(before) && /^[ \t]+[a-z]/.test(after) && !/^[ \t]+(and|or|with|for|on|developer|engineer|api)/.test(after);
}

/**
 * The known names in a text, in the order they come.
 * @returns {{ name: string, kind: string, first: number, last: number, from: number, to: number }[]} `first` and `last` count in `tokens`.
 */
function findNames(given, tokens = tokensOf(ready(given))) {
  const text = ready(given);
  const found = [];
  for (let first = 0; first < tokens.length; first++) {
    let hit = null;
    let key = "";
    for (let last = first; last < Math.min(tokens.length, first + MOST_WORDS); last++) {
      // A name doesn't run over a comma or into the next sentence.
      if (last > first && !/^( ?[-–/&.’'] ?| )$/.test(text.slice(tokens[last - 1].to, tokens[last].from).replace(/\s+/g, " "))) break;
      if (last > first && /\.\s/.test(text.slice(tokens[last - 1].to, tokens[last].from))) break;
      key += `${last > first ? " " : ""}${tokens[last].word}`;
      const item = INDEX.get(key) ?? (/[^s]s$/.test(key) ? INDEX.get(key.slice(0, -1)) : undefined);
      const place = { from: tokens[first].from, to: tokens[last].to };
      if (item && !(item.cased && isPlainWord(text, place, item.cased))) hit = { name: item.name, kind: item.kind, first, last, ...place };
    }
    if (hit) {
      found.push(hit);
      first = hit.last;
    }
  }
  return found;
}

/** The names, and those that come with them. */
function withImplied(names) {
  const all = new Set(names);
  for (let size = -1; size !== all.size; ) {
    size = all.size;
    for (const [from, to] of IMPLIES) if (from.some((name) => all.has(name))) for (const name of to) all.add(name);
  }
  return all;
}

module.exports = { findNames, KINDS, ready, tokensOf, withImplied };
