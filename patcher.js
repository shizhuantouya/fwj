const fs = require('fs');

// 这就是你要的“以后只需要在控制台输入什么什么”的解析器
const args = process.argv.slice(2);
if (args.length === 0) {
    console.log('❌ 用法: node patcher.js "修改代码"');
    process.exit(0);
}

try {
    // 直接接收 JSON 字符串，不再搞乱七八糟的 Base64 编码
    const patches = JSON.parse(args[0]);
    
    patches.forEach(p => {
        if (!fs.existsSync(p.file)) {
            console.log(`❌ 找不到文件: ${p.file}`);
            return;
        }
        let content = fs.readFileSync(p.file, 'utf8');
        
        if (p.type === 'replace') {
            if (!content.includes(p.target)) {
                console.log(`❌ 在 ${p.file} 中找不到目标代码`);
                return;
            }
            content = content.replace(p.target, p.replacement);
        } 
        else if (p.type === 'append') {
            content += '\n' + p.replacement;
        }
        
        fs.writeFileSync(p.file + '.bak', fs.readFileSync(p.file)); // 自动备份
        fs.writeFileSync(p.file, content, 'utf8');
        console.log(`✅ ${p.file} 修改成功！`);
    });
    console.log('\n🎉 搞定！请重启服务器查看效果。');
} catch (e) {
    console.log('❌ 语法错误，请检查复制的代码是否完整。');
    console.log(e.message);
}