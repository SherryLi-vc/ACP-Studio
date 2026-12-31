"""Built-in example with two independent inputs. Keep user text verbatim."""
def plan(b):
    # Freeze the chosen output language at creation, even if the operator
    # switches the UI to another language before approving the inputs.
    en = b.get('locale') == 'en'
    return dict(
        name=b['name'], goal=b['goal'], mode='custom', siteLocale='en' if en else 'zh-CN',
        accept=('Open page/index.html. Check the title and description, then switch themes.'
                if en else '打开 page/index.html，标题和介绍正确，能切换深浅色。'),
        avoid=('Display HTML tags in the description as plain text. Never run them as code.'
               if en else '介绍中写的标签只能显示为文字，不能当作网页脚本运行。'),
        tasks=[
            dict(id='copy', name='Copy' if en else '内容',
                 task='Prepare the title and description' if en else '整理项目标题和介绍'),
            dict(id='theme', name='Design' if en else '设计',
                 task='Create light and dark themes' if en else '为页面准备深浅两种配色'),
            dict(id='page', name='Build' if en else '集成',
                 task='Combine the text and styles on the home page' if en else '把文字和样式接到首页',
                 deps=['copy', 'theme']),
        ],
    )
