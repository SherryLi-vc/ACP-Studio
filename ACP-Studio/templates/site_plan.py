"""Built-in example with two independent inputs."""
def plan(b):
    return dict(name=b['name'],goal=b['goal'],mode='custom',accept='打开 page/index.html，标题和介绍正确，能切换深浅色。',
                       avoid='介绍中写的标签只能显示为文字，不能当作网页脚本运行。',
                       tasks=[dict(id='copy',name='内容',task='整理项目标题和介绍'),
                              dict(id='theme',name='设计',task='为页面准备深浅两种配色'),
                              dict(id='page',name='集成',task='把文字和样式接到首页',deps=['copy','theme'])])