# CourtLab · NBA 2K27 球员建模扫描仪

选择位置、身高、体重和臂展，查看这个体型可以达到的属性和徽章，再按目标类型调整球员。身高和臂展按英尺、英寸选择，体重以磅输入。

**[打开 CourtLab 在线建模扫描仪](https://courtlab-2k-builder.pages.dev/)**

在线版可直接扫描体型、比较类型权重、调整联动属性，并查看徽章与破帽。剩余属性点按浏览器计算结果显示为确定值或上下界。要对新体型进一步精算模板和剩余点数，可按下方步骤启动本机服务。

## 快速开始

下载并解压项目，直接用浏览器打开 `index.html`，即可离线扫描和调点。前端所需的数据随仓库提供。

要在本机精算模板的最大、最小投入和剩余属性点，在项目根目录执行以下命令。

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python server.py
```

Windows PowerShell 可用 `.\.venv\Scripts\Activate.ps1` 激活环境。服务启动后打开 [http://127.0.0.1:8277/](http://127.0.0.1:8277/)。需要使用其他端口时可运行 `python server.py --port 8278`。

## 三个工作区

| 标签页 | 可以查看或调整的内容 |
| --- | --- |
| 属性徽章潜能 | 21 项属性各自可达的上限、单枚徽章最高等级、同一分配可同时达成的徽章，以及可用主宰。 |
| 类型列表 | 一屏比较 21 项属性的原始权重和破帽增量。短条按本榜最高增量等比显示。默认比较同起点的首枚收益，「当前分配」显示下一枚的实际增量。 |
| 属性调整 | 从 60 总评省点、成型高投入或 99 总评模板开始，逐项调点、锁定或重置。联动属性同步更新，同时显示维持下限、剩余属性点、破帽增量和已达成徽章。 |

同一位置内更改体型时会保留当前目标和已有分配，超出新上限的部分自动下调。模板中的「候选」表示已找到可行方案，「已证最优」表示求解器已证明该点数是模型里的最优值。权重、总评预算、徽章门槛及已知数据缺口见[数据与计算口径](SOURCES.md)。

## 核验

使用 Node.js 运行内置回归检查，覆盖类型切换、联动、属性锁、徽章、破帽以及体型边界。

```sh
node scripts/verify.cjs
```

如已下载与本项目版本对应的参考数据集，可运行 `node scripts/verify.cjs /path/to/dataset` 对照实测样本。数据集版本和再生成命令见[数据来源](SOURCES.md#再生成与核验)。

在已安装本机精算依赖的虚拟环境中，可用 Chromium 验证类型合并、扫描取消、繁忙重试和多标签页任务查询。

```sh
python -m pip install playwright==1.60.0
python -m playwright install --no-shell chromium
python -m unittest scripts.test_workflows
```

## 更新线上站点

生产站点使用 Cloudflare Pages。维护者登录有此项目权限的 Cloudflare 账号后，在项目根目录执行以下命令，将当前版本发布到正式网址。

```sh
python3 scripts/build_pages.py
npx wrangler@4.76.0 pages deploy .wrangler/courtlab-public --project-name courtlab-2k-builder --branch main
```
