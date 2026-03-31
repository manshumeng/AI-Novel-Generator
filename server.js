const express = require('express');
const axios = require('axios');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// 存储目录
const NOVELS_DIR = path.join(__dirname, 'novels');
const SETTINGS_DIR = path.join(__dirname, 'settings');
const PROMPTS_DIR = path.join(__dirname, 'prompts');

// 创建目录
if (!fs.existsSync(NOVELS_DIR)) {
  fs.mkdirSync(NOVELS_DIR);
}
if (!fs.existsSync(SETTINGS_DIR)) {
  fs.mkdirSync(SETTINGS_DIR);
}
if (!fs.existsSync(PROMPTS_DIR)) {
  fs.mkdirSync(PROMPTS_DIR);
}

// 配置文件路径
const API_KEY_FILE = path.join(SETTINGS_DIR, 'api_key.json');

// 读取 API Key
function getApiKey() {
  try {
    // 优先从环境变量获取 API Key
    if (process.env.SILICONFLOW_API_KEY) {
      return process.env.SILICONFLOW_API_KEY;
    }
    
    // 本地开发时从文件获取
    if (fs.existsSync(API_KEY_FILE)) {
      const data = fs.readFileSync(API_KEY_FILE, 'utf8');
      const config = JSON.parse(data);
      return config.apiKey || 'your-api-key'; // 替换为默认 API Key
    }
    
    return 'your-api-key'; // 替换为默认 API Key
  } catch (error) {
    console.error('读取 API Key 失败:', error);
    return 'your-api-key'; // 替换为默认 API Key
  }
}

// 调用 SiliconFlow API 生成小说
app.post('/api/generate', async (req, res) => {
  const { model, title, type, wordCount, style, requirements, outline, apiKey } = req.body;
  
  // 验证参数
  if (!model || !title || !type || !wordCount) {
    return res.json({ success: false, error: '请填写必填字段' });
  }
  
  // 验证 API Key
  if (!apiKey) {
    return res.json({ success: false, error: '请提供 API Key' });
  }
  
  try {
    
    // 构建用户提示词
    let userPrompt = `请创作一篇题为《${title}》的${type}小说，字数在${wordCount}字左右，上下浮动10%。`;
    
    // 添加文风设定
    if (style) {
      userPrompt += ` 文风要求：${style}。`;
    }
    
    // 添加写作要求（优先级最高）- 放在提示词最前面以体现最高优先级
    if (requirements) {
      userPrompt = `【重要写作要求，必须严格遵守】${requirements}。\n\n${userPrompt}`;
    }
    
    // 添加故事大纲
    if (outline) {
      userPrompt += ` 故事大纲：${outline}。`;
    }
    
    const response = await axios.post('https://api.siliconflow.cn/v1/chat/completions', {
      model: model,
      messages: [
        {
          role: 'system',
          content: '你是一个专业的小说作家，擅长创作各种类型的小说。'
        },
        {
          role: 'user',
          content: userPrompt
        }
      ],
      temperature: 0.7,
      max_tokens: 2000
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      }
    });
    
    const novelContent = response.data.choices[0].message.content;
    const tokens = response.data.usage?.total_tokens || 0;
    
    res.json({ success: true, content: novelContent, tokens });
  } catch (error) {
    console.error('生成小说失败:', error);
    res.json({ success: false, error: error.response?.data?.error || '生成小说失败，请重试' });
  }
});

// 保存设置（API Key）
app.post('/api/settings', (req, res) => {
  const { apiKey } = req.body;
  
  try {
    fs.writeFileSync(API_KEY_FILE, JSON.stringify({ apiKey }, null, 2));
    res.json({ success: true });
  } catch (error) {
    console.error('保存设置失败:', error);
    res.json({ success: false, error: '保存设置失败，请重试' });
  }
});

// 获取设置（API Key）
app.get('/api/settings', (req, res) => {
  try {
    if (fs.existsSync(API_KEY_FILE)) {
      const data = fs.readFileSync(API_KEY_FILE, 'utf8');
      const config = JSON.parse(data);
      res.json({ success: true, apiKey: config.apiKey });
    } else {
      res.json({ success: true, apiKey: '' });
    }
  } catch (error) {
    console.error('获取设置失败:', error);
    res.json({ success: false, error: '获取设置失败' });
  }
});

// 保存小说
app.post('/api/save', (req, res) => {
  const { title, content } = req.body;
  const filename = `${title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_')}_${Date.now()}.txt`;
  const filePath = path.join(NOVELS_DIR, filename);
  
  try {
    fs.writeFileSync(filePath, content);
    res.json({ success: true, filename });
  } catch (error) {
    console.error('保存小说失败:', error);
    res.json({ success: false, error: '保存小说失败，请重试' });
  }
});

// 获取小说列表
app.get('/api/novels', (req, res) => {
  try {
    const files = fs.readdirSync(NOVELS_DIR);
    const novels = files.map(file => {
      const filePath = path.join(NOVELS_DIR, file);
      const stats = fs.statSync(filePath);
      return {
        filename: file,
        title: file.replace(/_.*/, ''),
        createdAt: stats.birthtime
      };
    });
    res.json({ success: true, novels });
  } catch (error) {
    console.error('获取小说列表失败:', error);
    res.json({ success: false, error: '获取小说列表失败' });
  }
});

// 获取小说内容
app.get('/api/novels/:filename', (req, res) => {
  const { filename } = req.params;
  const filePath = path.join(NOVELS_DIR, filename);
  
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    res.json({ success: true, content });
  } catch (error) {
    console.error('获取小说内容失败:', error);
    res.json({ success: false, error: '获取小说内容失败' });
  }
});

// 删除小说
app.delete('/api/novels/:filename', (req, res) => {
  const { filename } = req.params;
  const filePath = path.join(NOVELS_DIR, filename);
  
  try {
    fs.unlinkSync(filePath);
    res.json({ success: true });
  } catch (error) {
    console.error('删除小说失败:', error);
    res.json({ success: false, error: '删除小说失败' });
  }
});

// 保存提示词
app.post('/api/prompts', (req, res) => {
  const { title, content } = req.body;
  const id = Date.now().toString();
  const promptPath = path.join(PROMPTS_DIR, `${id}.json`);
  
  try {
    fs.writeFileSync(promptPath, JSON.stringify({ id, title, content }, null, 2));
    res.json({ success: true });
  } catch (error) {
    console.error('保存提示词失败:', error);
    res.json({ success: false, error: '保存提示词失败，请重试' });
  }
});

// 获取提示词列表
app.get('/api/prompts', (req, res) => {
  try {
    const files = fs.readdirSync(PROMPTS_DIR);
    const prompts = files.map(file => {
      const promptPath = path.join(PROMPTS_DIR, file);
      const data = fs.readFileSync(promptPath, 'utf8');
      return JSON.parse(data);
    });
    res.json({ success: true, prompts });
  } catch (error) {
    console.error('获取提示词列表失败:', error);
    res.json({ success: false, error: '获取提示词列表失败' });
  }
});

// 删除提示词
app.delete('/api/prompts/:id', (req, res) => {
  const { id } = req.params;
  const promptPath = path.join(PROMPTS_DIR, `${id}.json`);
  
  try {
    fs.unlinkSync(promptPath);
    res.json({ success: true });
  } catch (error) {
    console.error('删除提示词失败:', error);
    res.json({ success: false, error: '删除提示词失败' });
  }
});

// 记忆卡功能 - 总结内容
app.post('/api/summarize', async (req, res) => {
  const { content } = req.body;
  
  try {
    // 从存储文件获取 API Key
    const apiKey = getApiKey();
    
    const response = await axios.post('https://api.siliconflow.cn/v1/chat/completions', {
      model: 'deepseek-ai/deepseek-vl-7b-chat',
      messages: [
        {
          role: 'system',
          content: '你是一个专业的内容总结师，擅长将长文本总结为简洁的要点。'
        },
        {
          role: 'user',
          content: `请总结以下内容，提取核心要点，控制在 200 字以内：\n\n${content}`
        }
      ],
      temperature: 0.5,
      max_tokens: 500
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      }
    });
    
    const summary = response.data.choices[0].message.content;
    res.json({ success: true, summary });
  } catch (error) {
    console.error('总结内容失败:', error);
    res.json({ success: false, error: '总结内容失败，请重试' });
  }
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});