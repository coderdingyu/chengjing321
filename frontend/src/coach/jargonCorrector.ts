export type JargonCorrection = {
  from: string;
  to: string;
};

const JARGON_RULES: Array<[RegExp, string]> = [
  // Caching / Middleware / Messaging
  [/瑞迪斯|雷迪斯|锐迪斯|瑞迪丝|锐迪丝/g, "Redis"],
  [/卡夫卡|咔夫卡/g, "Kafka"],
  [/若比特\s*MQ|拉比特\s*MQ|兔子\s*MQ/gi, "RabbitMQ"],
  [/火箭\s*MQ|洛克特\s*MQ/gi, "RocketMQ"],
  [/恩金克斯|恩静克斯|引擎克斯|恩金X/gi, "Nginx"],
  [/纳科斯|那科斯|纳克斯/gi, "Nacos"],
  [/祖基珀|动物园管理员/g, "ZooKeeper"],
  [/亿莱斯蒂克|ES搜索引擎/gi, "Elasticsearch"],

  // Databases & Internals
  [/麦塞阔|麦赛阔|买赛阔|麦思阔|买思阔|迈塞阔/g, "MySQL"],
  [/波斯特格雷|波斯格雷/g, "PostgreSQL"],
  [/蒙哥\s*DB|芒果\s*DB|芒狗/gi, "MongoDB"],
  [/麦维\s*CC|MV\s*西西|M\s*V\s*C\s*C/gi, "MVCC"],
  [/因诺\s*DB|伊诺\s*DB|英诺\s*DB/gi, "InnoDB"],
  [/B\s*加\s*树|B\s*加树/gi, "B+树"],
  [/宾老格|并老格|宾洛格/g, "Binlog"],
  [/瑞杜日志|锐度日志/g, "Redo Log"],
  [/安杜日志/g, "Undo Log"],

  // Cloud / Infra / DevOps
  [/道克|多克尔|抖克/g, "Docker"],
  [/K\s*八\s*S|K\s*8\s*S|库伯内蒂斯|库伯奈蒂斯/gi, "Kubernetes"],
  [/普罗米修斯/g, "Prometheus"],
  [/格拉法纳/g, "Grafana"],
  [/西爱西迪|CI\s*CD/gi, "CI/CD"],
  [/杰恩金斯|詹金斯/g, "Jenkins"],

  // Languages / Frameworks / Frontend
  [/思普林\s*布特|斯普林布特|死普林布特/gi, "Spring Boot"],
  [/思普林\s*克劳德|斯普林克劳德/gi, "Spring Cloud"],
  [/麦巴蒂斯|买巴蒂斯/g, "MyBatis"],
  [/内蒂|奈蒂/g, "Netty"],
  [/瑞艾克特|锐艾克特/g, "React"],
  [/维优|V\s*U\s*E/gi, "Vue"],
  [/泰普斯克里普特|TS语言/gi, "TypeScript"],
  [/网瑞\s*TC|维布\s*RTC|韦伯\s*RTC/gi, "WebRTC"],
  [/维布索克特|韦伯索克特/g, "WebSocket"],
  [/格拉夫\s*QL/gi, "GraphQL"],
  [/派森|拍森/g, "Python"],
  [/派托奇|拍托奇/g, "PyTorch"],

  // Performance / Interview Metrics & AI Terms
  [/[Pp屁]\s*九九|[Pp屁]\s*99/g, "P99"],
  [/[Pp屁]\s*九五|[Pp屁]\s*95/g, "P95"],
  [/[Pp屁]\s*五零|[Pp屁]\s*50/g, "P50"],
  [/Q\s*屁\s*S|丘屁S|Q\s*P\s*S/gi, "QPS"],
  [/T\s*屁\s*S|T\s*P\s*S/gi, "TPS"],
  [/R\s*T\s*延迟|阿T/gi, "RT"],
  [/S\s*L\s*A/gi, "SLA"],
  [/R\s*A\s*G\s*检索|拉格检索/gi, "RAG 检索"],
  [/L\s*L\s*M/gi, "LLM"],
  [/[Gg]\s*[Mm]\s*[Vv]/g, "GMV"],
  [/[Dd]\s*[Aa]\s*[Uu]/g, "DAU"],
  [/[Rr]\s*[Oo]\s*[Ii]/g, "ROI"],
  [/[Cc]\s*[Tt]\s*[Rr]/g, "CTR"],
  [/[Cc]\s*[Vv]\s*[Rr]/g, "CVR"],
  [/[Aa]\s*[/／]\s*[Bb]\s*测试|[Aa]\s*[Bb]\s*实验/g, "A/B 测试"],
  [/S\s*T\s*A\s*R\s*法则/gi, "STAR 法则"],
];

/**
 * Deterministically normalizes high-frequency Chinese ASR homophone errors for technical
 * and business interview terminology while preserving spoken cadence and punctuation.
 */
export function correctInterviewJargon(text: string): {
  corrected: string;
  replacements: JargonCorrection[];
} {
  if (!text) return { corrected: "", replacements: [] };
  let output = text;
  const replacements: JargonCorrection[] = [];
  const seen = new Set<string>();

  for (const [pattern, target] of JARGON_RULES) {
    output = output.replace(pattern, (matched) => {
      if (matched !== target) {
        const key = `${matched}->${target}`;
        if (!seen.has(key)) {
          seen.add(key);
          replacements.push({ from: matched, to: target });
        }
      }
      return target;
    });
  }
  return { corrected: output, replacements };
}
